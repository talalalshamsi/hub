'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'..','command-center.js'),'utf8');
function run(expr){const ctx=vm.createContext({URL,Date,crypto:globalThis.crypto});vm.runInContext(code,ctx);return JSON.parse(JSON.stringify(vm.runInContext(expr,ctx)));}
const build=`
const d={notes:'PRIVATE-NOTE',members:[{docs:[{t:'PRIVATE-DOC'}]}],sections:{accounts:[{t:'PRIVATE-ACCOUNT'}]}};
ccMigrate(d);
const p=d.commandCenter.projects;
p['incira-pro'].items.push({id:'same',title:'Synthetic operations',cat:'task',status:'active',person:'claude',priority:'normal',due:'2026-12-28'});
p['incira-store'].items.push({id:'same',title:'Synthetic blocker',cat:'issue',status:'blocked',person:'sara',priority:'high',due:'2026-12-26'});
p['my-home'].items.push({id:'test',title:'Synthetic review',cat:'test',status:'review',person:'sara',priority:'urgent',due:'2026-12-27'});
p['almazaji'].items.push({id:'decision',title:'Synthetic decision',cat:'decision',status:'pending',person:'talal',priority:'normal',due:''});
p['talal-hub'].items.push({id:'unassigned',title:'Synthetic task',cat:'next',status:'pending',person:'unknown',priority:'high'});
p['jamiya'].items.push({id:'done',title:'Completed',cat:'task',status:'done',evidence:'test:pass'},{id:'note',title:'Plain note',cat:'note',status:'pending'});
`;
test('classifies each actionable record once; keeps sources and excludes unrelated personal stores',()=>{
 const r=run(`(()=>{${build}const before=JSON.stringify(d);const m=ccOpsModel(d,'2026-12-27',ccOpsDefaults());return {m,unchanged:JSON.stringify(d)===before}})()`);
 assert.deepEqual(r.m.counts,{all:5,operations:2,monitoring:1,development:1,decisions:1});
 assert.equal(r.m.overdue,1);assert.equal(r.m.unassigned,1);assert.equal(r.unchanged,true);
 assert.equal(r.m.visible[0].project,'incira-store');assert.equal(r.m.visible.find(i=>i.title==='Synthetic operations').group,'incira');
 assert.equal(r.m.visible.filter(i=>i.id==='same').length,2);
 assert.doesNotMatch(JSON.stringify(r.m),/PRIVATE-NOTE|PRIVATE-DOC|PRIVATE-ACCOUNT|Completed|Plain note/);
});
test('combines project, person, status and queue filters, including independent workspaces with same ID',()=>{
 const r=run(`(()=>{${build}return ccOpsModel(d,'2026-12-27',{queue:'monitoring',group:'incira',person:'sara',status:'blocked'}).visible})()`);
 assert.equal(r.length,1);assert.equal(r[0].project,'incira-store');assert.equal(r[0].id,'same');
 const same=run(`(()=>{${build}return ccOpsModel(d,'2026-12-27',{queue:'all',group:'incira',person:'all',status:'all'}).visible.map(i=>i.project)})()`);
 assert.deepEqual(same,['incira-store','incira-pro']);
});
test('empty or completed-only records do not imply monitoring success; awaiting decision remains distinct',()=>{
 const r=run(`(()=>{const d={};ccMigrate(d);d.commandCenter.projects['talal-hub'].items.push({id:'done',cat:'decision',status:'done'});return ccOpsModel(d,'2026-12-27',ccOpsDefaults())})()`);
 assert.deepEqual(r.counts,{all:0,operations:0,monitoring:0,development:0,decisions:0});assert.deepEqual(r.visible,[]);
 assert.equal(run("ccOpsQueue({cat:'decision',status:'blocked'})"),'decisions');
});
test('escapes titles and labels and emits only exact record targets and truthful local status',()=>{
 const r=run(`(()=>{${build}globalThis.DATA=d;globalThis.esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');p['my-home'].items.push({id:'safe',title:'<script>evil()</script>',cat:'task',status:'active'});return ccOpsPanel()})()`);
 assert.match(r,/&lt;script>evil\(\)&lt;\/script>/);assert.doesNotMatch(r,/<script>/);
 assert.match(r,/data-cc-focus="incira-store" data-cc-record="same"/);
 assert.match(r,/data-cc-focus="incira-pro" data-cc-record="same"/);
 assert.match(r,/سجلات محلية/);assert.match(r,/لا تمثل حالة الخوادم/);
 assert.doesNotMatch(r,/PRIVATE-NOTE|PRIVATE-DOC|PRIVATE-ACCOUNT/);
});
