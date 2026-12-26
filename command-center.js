'use strict';
// Local project tracking: all records are saved through the parent Hub's encrypted DATA.
const CC_WORKSPACES = Object.freeze([
  {id:'incira-pro',name:'INCIRA PRO',description:'الطلبات والطباعة والمخزون',icon:'◈',url:'https://talalalshamsi.github.io/print3d-calc/',repo:'https://github.com/talalalshamsi/print3d-calc'},
  {id:'incira-store',name:'INCIRA Store',description:'المتجر والتسويق',icon:'▤',url:'https://incira.ae/',repo:'https://github.com/talalalshamsi/incira'},
  {id:'my-home',name:'MY HOME 360',description:'إدارة بناء المنزل',icon:'⌂',url:'',repo:''},
  {id:'talal-hub',name:'TALAL HUB',description:'الحسابات والخدمات',icon:'▦',url:'',repo:'https://github.com/talalalshamsi/hub'}
]);
// A project may contain multiple independent workspaces. Keep their existing IDs
// and encrypted data keys intact so V9 records and backup archives remain compatible.
const CC_PROJECTS = Object.freeze([
  {id:'incira',name:'INCIRA PRO',description:'العمليات والطباعة والمتجر والتسويق',icon:'◈',workspaces:['incira-pro','incira-store']},
  {id:'my-home',name:'MY HOME 360',description:'إدارة بناء المنزل',icon:'⌂',workspaces:['my-home']},
  {id:'talal-hub',name:'TALAL HUB',description:'الحسابات والخدمات',icon:'▦',workspaces:['talal-hub']}
]);
const CC_CATS = {task:'مهمة',decision:'قرار / موافقة',test:'اختبار',issue:'مشكلة',spec:'مواصفة',next:'خطوة تالية',note:'ملاحظة',link:'ملف أو رابط'};
const CC_STATUS = {pending:'بانتظار التنفيذ',active:'قيد التنفيذ',review:'للمراجعة',done:'مكتمل',blocked:'متوقف'};
const CC_PEOPLE = {unassigned:'غير محدد',talal:'طلال',chatgpt:'ChatGPT',sara:'سارا',claude:'Claude Code'};
const CC_PRIORITY = {normal:'عادي',high:'عالي',urgent:'عاجل'};
let ccView = {project:'',category:'all',status:'all',search:'',form:'',edit:'',message:''};
let ccBusy = false;
function ccReset(){ccView={project:'',category:'all',status:'all',search:'',form:'',edit:'',message:''};}
function ccIsExcluded(item){
  const name=String(item?.t??'').trim().toLowerCase();
  return /^(?:hr(?: management)?|family tree|إجازات الموظفين|ادارة الموظفين|إدارة الموظفين|شجرة العائلة|عائلة الشامسي|شجرة عائلة الشامسي)(?:$|\s*[–—:])/.test(name);
}
function ccWebUrl(value){
  try{const u=new URL(String(value??'').trim());return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
function ccMigrate(data){
  const old=data.commandCenter&&typeof data.commandCenter==='object'?data.commandCenter:{};
  const projects=old.projects&&typeof old.projects==='object'?old.projects:{};
  for(const def of CC_WORKSPACES){
    const p=projects[def.id];
    if(!p || typeof p!=='object' || Array.isArray(p)){
      projects[def.id]={url:def.url,repo:def.repo,version:'',release:'',items:[],history:[],updatedAt:''};
      continue;
    }
    p.url=typeof p.url==='string'?p.url:def.url;
    p.repo=typeof p.repo==='string'?p.repo:def.repo;
    p.version=typeof p.version==='string'?p.version:'';
    p.release=typeof p.release==='string'?p.release:'';
    p.updatedAt=typeof p.updatedAt==='string'?p.updatedAt:'';
    if(!Array.isArray(p.items))p.items=[];
    if(!Array.isArray(p.history))p.history=[];
  }
  data.commandCenter={...old,projects};
}
function ccProject(id){return DATA.commandCenter.projects[id];}
function ccGroupItems(project, data=DATA){
  return project.workspaces.flatMap(id=>{
    const workspace=CC_WORKSPACES.find(w=>w.id===id);
    return data.commandCenter.projects[id].items.map(i=>({...i,project:id,projectName:workspace.name}));
  });
}
function ccStats(items){
  const tasks=items.filter(i=>i.cat==='task'||i.cat==='next');
  const done=tasks.filter(i=>i.status==='done').length;
  return {tasks:tasks.length,done,pct:tasks.length?Math.round(done/tasks.length*100):null,decisions:items.filter(i=>i.cat==='decision'&&i.status!=='done').length,issues:items.filter(i=>i.cat==='issue'&&i.status!=='done').length,review:items.filter(i=>i.status==='review').length};
}
function ccSelectOptions(values,selected){return Object.entries(values).map(([k,v])=>`<option value="${esc(k)}"${k===selected?' selected':''}>${esc(v)}</option>`).join('');}
function ccDate(value){const d=new Date(value);return value&&!isNaN(d)?d.toLocaleString('ar-AE',{dateStyle:'medium',timeStyle:'short'}):'لم يسجل تحديث';}
function ccLog(p,text){p.updatedAt=new Date().toISOString();p.history.unshift({at:p.updatedAt,text});}
function ccNewId(){return globalThis.crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');}
function ccMetric(v,t){return `<div class="cc-metric"><strong>${esc(v)}</strong><span>${esc(t)}</span></div>`;}
function ccCard(d){
  const items=ccGroupItems(d), s=ccStats(items), selected=ccView.project===d.id||d.workspaces.includes(ccView.project);
  const p=ccProject(d.workspaces[0]), version=d.workspaces.length>1?'العمليات + المتجر':p.version?'نسخة '+esc(p.version):'لم تسجل نسخة';
  return `<article class="cc-project ${selected?'selected':''}"><button type="button" class="cc-open" data-cc-project="${d.id}" aria-expanded="${selected}"><span class="cc-mark" aria-hidden="true">${d.icon}</span><span class="cc-project-title"><b>${d.name}</b><span>${d.description}</span></span></button><span class="cc-status">${s.pct===null?'لا مهام مسجلة':esc(s.done)+' / '+esc(s.tasks)+' مهام مكتملة · '+esc(s.pct)+'%'}</span>${s.pct===null?'':`<progress class="cc-progress" data-cc-group="${d.id}" value="${s.pct}" max="100" aria-label="نسبة إنجاز المهام"></progress>`}<small>${version} · ${s.decisions} موافقات</small></article>`;
}
function ccInciraNav(active){
  return `<nav class="cc-incira-nav" aria-label="أقسام INCIRA PRO">
    ${[['incira','نظرة موحدة'],['incira-pro','العمليات والطباعة'],['incira-store','المتجر والتسويق']].map(([id,label])=>`<button type="button" class="cc-btn ${active===id?'primary':''}" aria-pressed="${active===id}" data-cc-workspace="${id}">${label}</button>`).join('')}
  </nav>`;
}
function ccInciraOverview(){
  const group=CC_PROJECTS.find(d=>d.id==='incira'), items=ccGroupItems(group), s=ccStats(items);
  const recent=[...items].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))).slice(0,20);
  const summaries=group.workspaces.map(id=>{
    const w=CC_WORKSPACES.find(x=>x.id===id), p=ccProject(id), st=ccStats(p.items), url=ccWebUrl(p.url), repo=ccWebUrl(p.repo);
    return `<article class="cc-item"><b>${esc(w.name)}</b><p>${esc(w.description)}</p><small>${esc(p.version||'لم تسجل نسخة')} · ${esc(p.release||'لم تسجل حالة إصدار')}</small><small>${st.tasks-st.done} مهام مفتوحة · ${st.issues} مشكلات · ${st.decisions} قرارات معلقة</small><div class="cc-toolbar"><button class="cc-btn primary" type="button" data-cc-workspace="${id}">إدارة القسم</button>${url?`<a class="cc-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">فتح ${id==='incira-store'?'المتجر':'التطبيق'}</a>`:''}${repo?`<a class="cc-btn" href="${esc(repo)}" target="_blank" rel="noopener noreferrer">GitHub</a>`:''}</div></article>`;
  }).join('');
  return `<div class="cc-detail"><div class="cc-head"><div><h3>INCIRA PRO</h3><p>إدارة موحدة للعمليات والمتجر والتسويق</p></div><button type="button" class="cc-btn" data-cc-action="close">إغلاق</button></div>${ccInciraNav('incira')}<div class="cc-metrics">${ccMetric(s.tasks-s.done,'مهام مفتوحة')}${ccMetric(s.done,'مهام مكتملة')}${ccMetric(s.decisions,'قرارات')}${ccMetric(s.issues,'مشكلات')}</div><div class="cc-incira-areas">${summaries}</div><h3>أحدث سجلات INCIRA</h3>${recent.length?recent.map(i=>`<button type="button" class="cc-attention" data-cc-focus="${esc(i.project)}" data-cc-record="${esc(i.id)}"><span><b>${esc(i.title)}</b><small>${esc(i.projectName)} · ${esc(CC_PEOPLE[i.person]||CC_PEOPLE.unassigned)}</small></span><span class="cc-status">${esc(CC_STATUS[i.status]||'غير محدد')}</span></button>`).join(''):'<div class="cc-empty">لا توجد سجلات بعد. اختر قسماً لإضافة أول مهمة.</div>'}</div>`;
}
function ccAttention(){
  const all=CC_PROJECTS.flatMap(d=>ccGroupItems(d));
  const today=new Date().toLocaleDateString('sv-SE');
  const open=all.filter(i=>i.status!=='done');
  const need=open.filter(i=>i.cat==='decision'||i.cat==='issue'||i.status==='review'||i.status==='blocked'||i.priority==='urgent'||(i.due&&i.due<=today));
  const team=Object.entries(CC_PEOPLE).filter(([k])=>k!=='unassigned').map(([k,v])=>`<span class="cc-team">${esc(v)} · ${open.filter(i=>i.person===k).length} مفتوح</span>`).join('');
  return `<div class="cc-follow"><h3>متابعة الفريق والأولويات</h3><div class="cc-toolbar">${team}</div>${need.length?need.slice(0,8).map(i=>`<button type="button" class="cc-attention" data-cc-focus="${esc(i.project)}" data-cc-record="${esc(i.id)}"><span><b>${esc(i.title)}</b><small>${esc(i.projectName)} · ${esc(CC_PEOPLE[i.person]||CC_PEOPLE.unassigned)}</small></span><span class="cc-status">${esc(CC_STATUS[i.status]||'غير محدد')}</span></button>`).join(''):'<p class="cc-label">لا توجد أولويات مسجلة تحتاج متابعة.</p>'}</div>`;
}
function ccRender(){
  if(!DATA?.commandCenter)return '';
  const items=CC_PROJECTS.flatMap(d=>ccGroupItems(d)),s=ccStats(items);
  const def=CC_WORKSPACES.find(d=>d.id===ccView.project);
  return `<section class="cc" id="commandCenter" aria-label="TALAL PRO"><div class="cc-head"><div><h2>TALAL PRO</h2><p>مركز القيادة · المشاريع المعتمدة</p></div><span class="cc-lock">تخزين محلي مشفّر</span></div><div class="cc-metrics">${ccMetric(CC_PROJECTS.length,'المشاريع')}${ccMetric(s.tasks-s.done,'مهام مفتوحة')}${ccMetric(s.decisions,'قرارات معلقة')}${ccMetric(s.issues,'مشكلات مفتوحة')}</div><div class="cc-projects">${CC_PROJECTS.map(ccCard).join('')}</div>${ghPanel()}${ccAttention()}<div id="cc-detail">${ccView.project==='incira'?ccInciraOverview():def?ccDetail(def):'<p class="cc-label">اختر مشروعاً لمتابعة المهام والاختبارات والقرارات. الأرقام من سجلاتك المحلية وليست قياساً آلياً للمشروع.</p>'}</div></section>`;
}
function ccDetail(def){
  const p=ccProject(def.id), s=ccStats(p.items);
  const visible=p.items.filter(i=>(ccView.category==='all'||i.cat===ccView.category)&&(ccView.status==='all'||i.status===ccView.status)&&[i.title,i.details,i.evidence,CC_PEOPLE[i.person]].join(' ').toLowerCase().includes(ccView.search.toLowerCase()));
  const url=ccWebUrl(p.url),repo=ccWebUrl(p.repo);
  return `<div class="cc-detail"><div class="cc-head"><div><h3>${def.name}</h3><p>${esc(def.description)}</p></div><button type="button" class="cc-btn" data-cc-action="close">إغلاق</button></div>${def.id.startsWith('incira-')?ccInciraNav(def.id):''}<div class="cc-toolbar">${url?`<a class="cc-btn primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">فتح التطبيق</a>`:def.id==='talal-hub'?'<button type="button" class="cc-btn primary" data-cc-action="hub">الحسابات والخدمات</button>':''}${repo?`<a class="cc-btn" href="${esc(repo)}" target="_blank" rel="noopener noreferrer">GitHub</a>`:''}<button type="button" class="cc-btn" data-cc-action="meta">إعدادات المشروع</button></div><p class="cc-label">${esc(p.release||'لم تسجل حالة إصدار')} · ${esc(ccDate(p.updatedAt))} · ${s.review} للمراجعة</p><div class="cc-message" role="status">${esc(ccView.message)}</div>${ccView.form==='meta'?ccMetaForm(p):''}<div class="cc-toolbar"><button type="button" class="cc-btn primary" data-cc-action="add">إضافة سجل</button><select id="cc-category" aria-label="نوع السجل">${ccSelectOptions({all:'جميع الأنواع',...CC_CATS},ccView.category)}</select><select id="cc-status" aria-label="حالة السجل">${ccSelectOptions({all:'جميع الحالات',...CC_STATUS},ccView.status)}</select><input type="search" id="cc-search" aria-label="بحث داخل المشروع" placeholder="بحث في السجلات" value="${esc(ccView.search)}"></div>${ccView.form==='item'?ccItemForm(p.items.find(i=>i.id===ccView.edit)):''}<div id="cc-records">${ccItems(visible)}</div><details><summary>سجل التعديلات (${p.history.length})</summary><div class="cc-log">${p.history.length?p.history.slice(0,100).map(h=>`<div>${esc(h.text)}<small> · ${esc(ccDate(h.at))}</small></div>`).join(''):'<p>لا توجد تعديلات بعد.</p>'}</div></details></div>`;
}
function ccMetaForm(p){
  return `<form class="cc-form" id="cc-meta-form"><label>رابط التطبيق<input name="url" type="url" placeholder="https://" value="${esc(p.url)}"></label><label>رابط المستودع<input name="repo" type="url" placeholder="https://" value="${esc(p.repo)}"></label><div class="cc-fields"><label>آخر نسخة معتمدة أو SHA<input name="version" maxlength="120" value="${esc(p.version)}"></label><label>حالة الإصدار<input name="release" maxlength="160" value="${esc(p.release)}" placeholder="اختبار / انتظار قرار طلال"></label></div><div class="cc-toolbar"><button class="cc-btn primary" type="submit">حفظ الإعدادات</button><button class="cc-btn" type="button" data-cc-action="cancel">إلغاء</button></div></form>`;
}
function ccItemForm(i={}){
  return `<form class="cc-form" id="cc-item-form"><h3>${i.id?'تعديل السجل':'إضافة سجل للمشروع'}</h3><label>العنوان<input name="title" required maxlength="200" value="${esc(i.title||'')}"></label><div class="cc-fields"><label>النوع<select name="cat">${ccSelectOptions(CC_CATS,i.cat||'task')}</select></label><label>الحالة<select name="status">${ccSelectOptions(CC_STATUS,i.status||'pending')}</select></label><label>المسؤول<select name="person">${ccSelectOptions(CC_PEOPLE,i.person||'unassigned')}</select></label><label>الأولوية<select name="priority">${ccSelectOptions(CC_PRIORITY,i.priority||'normal')}</select></label><label>الموعد<input name="due" type="date" value="${esc(i.due||'')}"></label></div><label>التفاصيل<textarea name="details" maxlength="4000">${esc(i.details||'')}</textarea></label><label>الدليل / نتيجة الاختبار / الرابط<textarea name="evidence" maxlength="2000" placeholder="سجل النتيجة الفعلية قبل إعلان الاكتمال">${esc(i.evidence||'')}</textarea></label><div class="cc-toolbar"><button type="submit" class="cc-btn primary">حفظ السجل</button><button type="button" class="cc-btn" data-cc-action="cancel">إلغاء</button></div></form>`;
}
function ccItems(items){
  return items.length?`<div class="cc-log">${items.map(i=>`<article class="cc-item"><div class="cc-head"><b>${esc(i.title)}</b><span class="cc-status">${esc(CC_STATUS[i.status]||'غير محدد')}</span></div><small>${esc(CC_CATS[i.cat]||i.cat)} · ${esc(CC_PEOPLE[i.person]||CC_PEOPLE.unassigned)} · ${esc(CC_PRIORITY[i.priority]||CC_PRIORITY.normal)}${i.due?' · '+esc(i.due):''}</small>${i.details?`<p>${esc(i.details)}</p>`:''}${i.evidence?`<p><strong>الدليل:</strong> ${esc(i.evidence)}</p>`:''}${ccWebUrl(i.evidence)?`<a href="${esc(ccWebUrl(i.evidence))}" target="_blank" rel="noopener noreferrer">فتح الدليل</a>`:''}<div class="cc-toolbar"><button type="button" class="cc-btn" data-cc-edit="${esc(i.id)}">تعديل</button><button type="button" class="cc-btn danger" data-cc-delete="${esc(i.id)}">حذف</button></div></article>`).join('')}</div>`:'<div class="cc-empty">لا توجد سجلات مطابقة.</div>';
}
function ccRefresh(){
  const old=document.getElementById('commandCenter');if(!old||!DATA)return;
  old.outerHTML=ccRender();ccBind();ghMount();
}
async function ccPersist(p,change,message){
  if(ccBusy||!KEY||!DATA)return;
  ccBusy=true;
  let snapshot=JSON.stringify(p),owner=DATA,project=ccView.project;
  try{change();await save();if(DATA===owner){ccView.form='';ccView.edit='';ccView.message=message;ccRefresh();}}
  catch(e){if(DATA===owner){DATA.commandCenter.projects[project]=JSON.parse(snapshot);ccView.message='تعذر الحفظ؛ لم يعتمد التغيير.';ccRefresh();}}
  finally{ccBusy=false;}
}
function ccBind(){
  const root=document.getElementById('commandCenter');if(!root)return;
  root.querySelectorAll('[data-cc-project]').forEach(b=>b.onclick=()=>{if(ccBusy)return;const id=b.dataset.ccProject;ccReset();ccView.project=id;ccRefresh();document.getElementById('cc-detail')?.scrollIntoView({block:'nearest'});});
  root.querySelectorAll('[data-cc-focus]').forEach(b=>b.onclick=()=>{if(ccBusy)return;ccReset();ccView.project=b.dataset.ccFocus;ccView.edit=b.dataset.ccRecord;ccView.form='item';ccRefresh();document.getElementById('cc-detail')?.scrollIntoView({block:'start'});});
  root.querySelectorAll('[data-cc-workspace]').forEach(b=>b.onclick=()=>{if(ccBusy)return;ccReset();ccView.project=b.dataset.ccWorkspace;ccRefresh();document.getElementById('cc-detail')?.scrollIntoView({block:'start'});});
  if(ccView.project==='incira'){
    root.querySelector('[data-cc-action="close"]').onclick=()=>{if(ccBusy)return;ccReset();ccRefresh();};
    return;
  }
  const id=ccView.project;if(!id)return;const p=ccProject(id);
  root.querySelectorAll('[data-cc-action]').forEach(b=>b.onclick=()=>{
    if(ccBusy)return;
    switch(b.dataset.ccAction){case 'close':ccReset();break;case 'hub':TAB='accounts';render();window.scrollTo(0,0);return;case 'meta':ccView.form='meta';break;case 'add':ccView.form='item';ccView.edit='';break;case 'cancel':ccView.form='';ccView.edit='';break;}ccView.message='';ccRefresh();
  });
  function updateRecords(){const target=root.querySelector('#cc-records');target.innerHTML=ccItems(p.items.filter(i=>(ccView.category==='all'||i.cat===ccView.category)&&(ccView.status==='all'||i.status===ccView.status)&&[i.title,i.details,i.evidence,CC_PEOPLE[i.person]].join(' ').toLowerCase().includes(ccView.search.toLowerCase())));bindItems();}
  function bindItems(){
    root.querySelectorAll('[data-cc-edit]').forEach(b=>b.onclick=()=>{if(ccBusy)return;ccView.form='item';ccView.edit=b.dataset.ccEdit;ccView.message='';ccRefresh();});
    root.querySelectorAll('[data-cc-delete]').forEach(b=>b.onclick=()=>{const i=p.items.find(x=>x.id===b.dataset.ccDelete);if(i&&!ccBusy&&confirmBox('حذف هذا السجل فقط؟'))ccPersist(p,()=>{p.items=p.items.filter(x=>x.id!==i.id);ccLog(p,'حذف: '+i.title);},'تم حذف السجل.');});
  }
  bindItems();
  root.querySelector('#cc-category').onchange=e=>{ccView.category=e.target.value;updateRecords();};
  root.querySelector('#cc-status').onchange=e=>{ccView.status=e.target.value;updateRecords();};
  root.querySelector('#cc-search').oninput=e=>{ccView.search=e.target.value;updateRecords();};
  const meta=root.querySelector('#cc-meta-form');
  if(meta)meta.onsubmit=e=>{e.preventDefault();const f=new FormData(meta);const url=String(f.get('url')).trim(),repo=String(f.get('repo')).trim();if((url&&!ccWebUrl(url))||(repo&&!ccWebUrl(repo))){ccView.message='أدخل رابط HTTP أو HTTPS صالحاً.';root.querySelector('.cc-message').textContent=ccView.message;return;}ccPersist(p,()=>{Object.assign(p,{url:ccWebUrl(url),repo:ccWebUrl(repo),version:String(f.get('version')).trim(),release:String(f.get('release')).trim()});ccLog(p,'تحديث إعدادات المشروع');},'تم حفظ الإعدادات.');};
  const form=root.querySelector('#cc-item-form');
  if(form)form.onsubmit=e=>{e.preventDefault();const f=new FormData(form),get=k=>String(f.get(k)||'').trim();const i={id:ccView.edit||ccNewId(),title:get('title'),cat:get('cat'),status:get('status'),person:get('person'),priority:get('priority'),due:get('due'),details:get('details'),evidence:get('evidence'),updatedAt:new Date().toISOString()}; if(!i.title||!Object.hasOwn(CC_CATS,i.cat)||!Object.hasOwn(CC_STATUS,i.status)||!Object.hasOwn(CC_PEOPLE,i.person)||!Object.hasOwn(CC_PRIORITY,i.priority))return; if(i.status==='done'&&['task','test','issue','decision','next'].includes(i.cat)&&!i.evidence){ccView.message='أضف دليلاً أو نتيجة أو مرجع القرار قبل تسجيل الاكتمال.';root.querySelector('.cc-message').textContent=ccView.message;form.querySelector('[name="evidence"]').focus();return;}ccPersist(p,()=>{const at=p.items.findIndex(x=>x.id===i.id);if(at<0)p.items.unshift(i);else p.items[at]=i;ccLog(p,(at<0?'إضافة: ':'تعديل: ')+i.title);},'تم حفظ السجل.');};
}
