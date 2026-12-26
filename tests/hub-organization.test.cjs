const test=require('node:test');
const assert=require('node:assert/strict');
const H=require('../hub-organization.js');
const legacy=()=>({sections:{taraf:[
 {t:'الموقع',s:'talalalshamsi.github.io/taraf',u:'https://talalalshamsi.github.io/taraf/'},
 {t:'إنستغرام',s:'@tarafdesign9',u:'https://www.instagram.com/tarafdesign9/'},
 {t:'تيك توك',s:'@tarafdesign9',u:'https://www.tiktok.com/@tarafdesign9'},
 {t:'رابط شخصي',s:'احتفظ به',u:'https://example.test/'}
],social:[]},members:[{name:'أنا',docs:[{t:'الرخصة التجارية · ترف',p:['a'],d:'2027-01-01'}]},{name:'Synthetic',docs:[{t:'جواز',p:[]}]}],notes:'legacy note'});
test('old shipped INCIRA links update, unverified TikTok is not linked, custom link retained',()=>{
 const d=legacy();H.migrate(d);assert.equal(d.sections.taraf[0].u,'https://incira.ae/');assert.equal(d.sections.taraf[1].u,'https://www.instagram.com/incira.ae/');assert.equal(d.sections.taraf[2].u,'');assert.equal(d.sections.taraf[3].u,'https://example.test/');
});
test('migration preserves manually customized link and social records',()=>{
 const d=legacy();d.sections.taraf[0].s='my custom text';d.sections.taraf[1].u='https://example.test/instagram';d.sections.social=[{t:'custom',u:'https://example.test/'}];H.migrate(d);assert.equal(d.sections.taraf[0].s,'my custom text');assert.equal(d.sections.taraf[1].u,'https://example.test/instagram');assert.equal(d.sections.social.length,1);
});
test('migration seeds personal handles only in initially empty list and respects intentional clears',()=>{
 const d=legacy();H.migrate(d);assert.equal(d.sections.social.length,4);assert.equal(d.sections.social[0].s,'@almazaji');d.sections.social=[];d.sections.taraf[0].u='';H.migrate(d);assert.equal(d.sections.social.length,0);assert.equal(d.sections.taraf[0].u,'');
});
test('document categorization is non-destructive and manually changed categories survive',()=>{
 const d=legacy();H.migrate(d);assert.deepEqual(d.members[0].docs[0],{t:'الرخصة التجارية · ترف',p:['a'],d:'2027-01-01',category:'business'});assert.equal(d.members[1].docs[0].category,'family');d.members[0].docs[0].category='other';H.migrate(d);assert.equal(d.members[0].docs[0].category,'other');assert.equal(d.notes,'legacy note');
});
test('multiple notes remain separate and searchable by title/body/category, newest first',()=>{
 const d=legacy();H.migrate(d);d.noteCards=[{id:'1',title:'note one',body:'needle',category:'work',updatedAt:1},{id:'2',title:'note two',body:'needle',category:'ideas',updatedAt:2},{id:'3',title:'unrelated',body:'other',category:'personal',updatedAt:3}];
 assert.deepEqual(H.notes(d,'NEEDLE').map(n=>n.id),['2','1']);assert.deepEqual(H.notes(d,'needle','work').map(n=>n.id),['1']);assert.deepEqual(H.notes(d,'أفكار').map(n=>n.id),['2']);assert.equal(d.notes,'legacy note');
});
test('invalid notes are excluded rather than rendered',()=>{
 assert.equal(H.validNote({title:'bad'}),false);assert.equal(H.notes({noteCards:[{id:'1',title:'bad',body:'',category:'__proto__',updatedAt:1},null]}).length,0);
});
test('document filtering returns original indices and sorts flagged dates first',()=>{
 const m={docs:[{t:'Later',d:'2029-02-05',category:'personal'},{t:'Late',d:'2026-01-01',category:'business'},{t:'None',d:'',category:'personal'}]};const status=d=>({flag:d==='2026-01-01'});
 assert.deepEqual(H.documents(m,'','all','all',status).map(x=>x.i),[1,0,2]);assert.deepEqual(H.documents(m,'','business','due',status).map(x=>x.i),[1]);assert.deepEqual(H.documents(m,'','all','undated',status).map(x=>x.i),[2]);
});
test('invalid calendar dates including normalized dates and CRLF fail validation',()=>{
 for(const d of ['', '2027-02-29','2026-04-31','2027-01-01\r\nSUMMARY:fake','2027-13-01'])assert.equal(H.dateValid(d),false,d);
 assert.equal(H.dateValid('2028-02-29'),true);
});
