'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const css=fs.readFileSync(require.resolve('../hub-design.css'),'utf8');
const subs=fs.readFileSync(require.resolve('../subscriptions-ui.js'),'utf8');
const section=html.slice(html.indexOf('/* ---------- sheets ---------- */'),html.indexOf('function editItem(sec, i)'));
function modalHarness(){
  const handlers={}, scheduled=[];let current=null, cleaned=0;
  const body={appendChild(s){current=s;s.isConnected=true;}};
  let doc;
  const el=(id,options={})=>({id,disabled:false,tabIndex:0,isConnected:true,inert:false,attrs:{},getClientRects(){return options.hidden?[]:[{}]},closest(){return this.inert?this:null},setAttribute(k,v){this.attrs[k]=v},focus(){doc.activeElement=this},...options});
  const app=el('app'),tabs=el('tabs'),opener=el('opener'),title=el('title');
  doc={body,activeElement:opener,addEventListener(name,fn){handlers[name]=fn},getElementById(id){return id==='sheet'?current:id==='opener'?opener:null;},
    createElement(){const first=el('sNo'),last=el('sOk'),hidden=el('hidden',{hidden:true}),panel=el('panel',{tabIndex:-1});panel.querySelectorAll=()=>[first,hidden,last];
      const s={id:'sheet',first,last,panel,contains(e){return [first,last,panel,hidden].includes(e)},querySelector(q){if(q==='.panel')return panel;if(q==='#hub-dialog-title')return this.innerHTML.includes('hub-dialog-title')?title:null;if(q==='#hub-dialog-message')return this.innerHTML.includes('hub-dialog-message')?title:null;if(q==='#sOk:disabled')return last.disabled?last:null;if(q==='#sOk')return last;return null},remove(){current=null;this.isConnected=false;doc.activeElement=body;}};return s;
    }};
  app.querySelector=()=>null;
  const ctx=vm.createContext({document:doc,$app:app,$tabs:tabs,freeUrls(){cleaned++},requestAnimationFrame(f){scheduled.push(f)},esc:x=>x});
  vm.runInContext(section,ctx);
  const open=()=>vm.runInContext("sheet(sbar('Cancel','Synthetic title','Save'))",ctx);
  const key=(s,key,shiftKey=false)=>{let prevented=false;s.onkeydown({key,shiftKey,preventDefault(){prevented=true},stopPropagation(){}});return prevented};
  return {doc,app,tabs,opener,ctx,open,key,handlers,scheduled,cleaned:()=>cleaned,current:()=>current};
}
test('modal has a name, focus is trapped and the opener and background are restored',()=>{
  const h=modalHarness(),s=h.open();
  assert.equal(s.panel.attrs['aria-labelledby'],'hub-dialog-title');
  assert.equal(h.doc.activeElement,s.first);assert.equal(h.app.inert,true);assert.equal(h.tabs.inert,true);
  assert.equal(h.key(s,'Tab',true),true);assert.equal(h.doc.activeElement,s.last);
  assert.equal(h.key(s,'Tab'),true);assert.equal(h.doc.activeElement,s.first);
  h.doc.activeElement=h.opener;h.handlers.focusin({target:h.opener});assert.equal(h.doc.activeElement,s.first);
  assert.equal(h.key(s,'Escape'),true);assert.equal(h.current(),null);assert.equal(h.app.inert,false);assert.equal(h.tabs.inert,false);
  assert.equal(h.doc.activeElement,h.opener);assert.equal(h.cleaned(),1);
});
test('a busy dialog cannot dismiss by Escape or backdrop; replacement retains original opener and cleanup',()=>{
  const h=modalHarness(),s=h.open();s.last.disabled=true;
  h.key(s,'Escape');s.onclick({target:s});assert.equal(h.current(),s);
  vm.runInContext('onSheetClose=()=>{globalThis.cleanup=(globalThis.cleanup||0)+1}',h.ctx);
  const next=h.open();assert.notEqual(next,s);assert.equal(h.ctx.cleanup,1);assert.equal(h.app.inert,true);
  h.key(next,'Escape');assert.equal(h.doc.activeElement,h.opener);assert.equal(h.current(),null);assert.equal(h.cleaned(),2);
});
test('lock errors, link fields and landmarks have accessible names without revealing PIN values',()=>{
  assert.match(html,/<main id="app"><\/main>/);
  assert.match(html,/<nav[^>]*aria-label="التنقل الرئيسي"/);
  assert.match(html,/<div class="err" id="err" role="alert">/);
  assert.match(html,/<div class="dots" id="dots" aria-hidden="true">/);
  assert.match(html,/<input id="f3" aria-label="رابط الورقة/);
  assert.match(html,/<textarea id="bt" aria-label="الروابط بالجملة"/);
});
function luminance(hex){
 const rgb=hex.match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
}
test('muted version text passes 4.5 contrast on both light surfaces',()=>{
 const root=css.match(/:root\s*\{([^}]+)\}/)[1];
 const token=name=>root.match(new RegExp('--'+name+':#([0-9a-f]{6}|[0-9a-f]{3})(?:;|\\s)'))[1];
 const ratio=(a,b)=>{const vals=[luminance(a),luminance(b)].sort((a,b)=>b-a);return (vals[0]+.05)/(vals[1]+.05)};
 assert.ok(ratio(token('ink3'),token('bg'))>=4.5);
 assert.ok(ratio(token('ink3'),'ffffff')>=4.5);
});
test('target specifications, text scaling and compact calendar fallback are wired to existing data view',()=>{
 assert.match(css,/\.th \.x\s*\{[^}]*width:44px; height:44px/);
 assert.match(css,/\.switch,\.switch\.on\s*\{[^}]*height:44px/);
 assert.match(css,/\.tabs button span\s*\{[^}]*white-space:normal/);
 assert.match(css,/\.org-controls\s*\{ grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/\.org-filter\s*\{ display:grid; grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,9rem\),1fr\)\)/);
 assert.match(css,/\.sub-grid \.sub-day\s*\{[^}]*min-width:44px/);
 assert.match(css,/@media\(max-width:375px\)\s*\{\s*\.sub-compact-day\s*\{ display:grid; \}\s*\.sub-week,\.sub-grid\s*\{ display:none; \}/);
 assert.match(subs,/id="subDayPicker"/);assert.match(subs,/by\('subDayPicker'\)\.onchange=e=>\{subDay=e\.target\.value;render\(\)/);
 assert.match(subs,/const selected=subDay\?events\.filter\(e=>e\.date===subDay\):events/);
});
