'use strict';
// Local project tracking: all records are saved through the parent Hub's encrypted DATA.
// Owner-specific entry points can be supplied only by a private deployment, never the public repository.
const CC_HOME_SEED=Object.freeze({
  url:ccWebUrl(globalThis.HUB_OWNER_LINKS?.['my-home']?.url),
  repo:ccWebUrl(globalThis.HUB_OWNER_LINKS?.['my-home']?.repo)
});
// The new personal page is an owner-only share link, never committed to the public repo.
const CC_PERSONAL_SITE=ccWebUrl(globalThis.HUB_OWNER_LINKS?.almazaji?.url);
const CC_RETIRED_PERSONAL_SITE='https://almazaji.jadeclematis.chatgpt.site/';
const CC_RELATED_LINKS=Object.freeze({
  'incira-store':[{url:'https://shop.incira.ae/',label:'متجر Shopify'}],
  'incira-studio':[{url:'https://shop.incira.ae/collections/3d-gifts',label:'منتجات 3D في المتجر'}],
  'incira-marketing':[{url:'https://www.instagram.com/incira.ae/',label:'إنستغرام INCIRA'}]
});
const CC_WORKSPACES = Object.freeze([
  {id:'incira-pro',name:'INCIRA PRO',description:'الطلبات والطباعة والمخزون',icon:'◈',url:'https://talalalshamsi.github.io/print3d-calc/',repo:'https://github.com/talalalshamsi/print3d-calc'},
  {id:'incira-store',name:'INCIRA Store',description:'المتجر والمبيعات الإلكترونية',icon:'▤',url:'https://incira.ae/',repo:'https://github.com/talalalshamsi/incira'},
  {id:'incira-studio',name:'INCIRA 3D STUDIO',description:'التصاميم والنماذج والطباعة',icon:'◇',url:'',repo:''},
  {id:'incira-marketing',name:'INCIRA MARKETING',description:'الهوية والمحتوى والحملات',icon:'✦',url:'',repo:''},
  {id:'my-home',name:'MY HOME 360',description:'إدارة بناء المنزل',icon:'⌂',url:CC_HOME_SEED.url,repo:CC_HOME_SEED.repo},
  {id:'talal-hub',name:'TALAL HUB',description:'الحسابات والخدمات',icon:'▦',url:'',repo:'https://github.com/talalalshamsi/hub'},
  {id:'uae-calendar',name:'تقويم الإمارات',description:'الإجازات والفعاليات',icon:'◷',url:'https://talalalshamsi.github.io/UAE-calendar/',repo:'https://github.com/talalalshamsi/UAE-calendar'},
  {id:'jamiya',name:'جمعيتي',description:'متابعة الجمعية والأعضاء',icon:'◎',url:'https://talalalshamsi.github.io/jamiya/',repo:'https://github.com/talalalshamsi/jamiya'},
  {id:'almazaji',name:'المزاجي',description:'الهوية الشخصية والمحتوى والتصوير',icon:'✧',url:CC_PERSONAL_SITE,repo:''}
]);
// A project may contain multiple independent workspaces. Keep their existing IDs
// and encrypted data keys intact so V9 records and backup archives remain compatible.
const CC_PROJECTS = Object.freeze([
  {id:'incira',name:'INCIRA PRO',description:'العمليات والطباعة والمتجر والتسويق',icon:'◈',workspaces:['incira-pro','incira-store','incira-studio','incira-marketing']},
  {id:'my-home',name:'MY HOME 360',description:'إدارة بناء المنزل',icon:'⌂',workspaces:['my-home']},
  {id:'talal-hub',name:'TALAL HUB',description:'الحسابات والخدمات',icon:'▦',workspaces:['talal-hub']},
  {id:'uae-calendar',name:'تقويم الإمارات',description:'الإجازات والفعاليات',icon:'◷',workspaces:['uae-calendar']},
  {id:'jamiya',name:'جمعيتي',description:'الجمعية والأعضاء',icon:'◎',workspaces:['jamiya']},
  {id:'almazaji',name:'المزاجي',description:'الهوية الشخصية والتصوير',icon:'✧',workspaces:['almazaji']}
]);
const CC_CATS = {task:'مهمة',decision:'قرار / موافقة',test:'اختبار',issue:'مشكلة',spec:'مواصفة',next:'خطوة تالية',note:'ملاحظة',link:'ملف أو رابط'};
const CC_STATUS = {pending:'بانتظار التنفيذ',active:'قيد التنفيذ',review:'للمراجعة',done:'مكتمل',blocked:'متوقف'};
const CC_PEOPLE = {unassigned:'غير محدد',talal:'طلال',chatgpt:'ChatGPT',sara:'سارا',claude:'Claude Code'};
const CC_PRIORITY = {normal:'عادي',high:'عالي',urgent:'عاجل'};
let ccView = {project:'',category:'all',status:'all',search:'',form:'',edit:'',message:''};
let ccBusy = false;
const CC_OPS_QUEUES={all:'الكل',operations:'العمليات',monitoring:'المراقبة',development:'التطوير',decisions:'القرارات'};
const ccOpsDefaults=()=>({queue:'all',group:'all',person:'all',status:'all'});
let ccOpsView=ccOpsDefaults();
function ccReset(){ccOpsView=ccOpsDefaults();ccAdding=false;ccAddError='';ccView={project:'',category:'all',status:'all',search:'',form:'',edit:'',message:''};}
function ccIsExcluded(item){
  const name=String(item?.t??'').trim().toLowerCase();
  // Retired shortcuts are hidden even from old encrypted vaults and restored backups.
  return /^(?:مصاريف|المصاريف|تطبيق المصاريف|قهوتي)$/.test(name) ||
  /^(?:hr(?: management)?|family tree|إجازات الموظفين|ادارة الموظفين|إدارة الموظفين|شجرة العائلة|عائلة الشامسي|شجرة عائلة الشامسي)(?:$|\s*[–—:])/.test(name);
}
function ccWebUrl(value){
  try{const u=new URL(String(value??'').trim());return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
function ccCustom(data=DATA){
  const list=data?.commandCenter?.custom;
  if(!Array.isArray(list))return [];
  const seen=new Set();
  return list.filter(d=>d&&typeof d==='object'&&/^custom-[a-f0-9-]{16,36}$/.test(d.id)&&typeof d.name==='string'&&d.name.trim()&&d.name.length<=80&&!ccIsExcluded({t:d.name})&&!seen.has(d.id)&&seen.add(d.id)).map(d=>({id:d.id,name:d.name,description:typeof d.description==='string'?d.description.slice(0,160):'',icon:'◇',url:'',repo:''}));
}
function ccWorkspaces(data=DATA){return [...CC_WORKSPACES,...ccCustom(data)];}
function ccProjects(data=DATA){return [...CC_PROJECTS,...ccCustom(data).map(d=>({...d,workspaces:[d.id]}))];}
function ccMigrate(data){
  const old=data.commandCenter&&typeof data.commandCenter==='object'?data.commandCenter:{};
  const projects=old.projects&&typeof old.projects==='object'?old.projects:{};
  for(const def of ccWorkspaces(data)){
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
  // Only seed newly verified link defaults once, into empty fields. Existing
  // manual links and later intentional clear operations must survive upgrades.
  const seeds=old.linkSeedsV1&&typeof old.linkSeedsV1==='object'&&!Array.isArray(old.linkSeedsV1)?{...old.linkSeedsV1}:{};
  for(const [id,fields] of Object.entries({'my-home':CC_HOME_SEED,almazaji:{url:CC_PERSONAL_SITE}})){
    const p=projects[id];
    for(const [field,value] of Object.entries(fields)){
      const mark=id+':'+field;
      if(!value||seeds[mark]===true)continue;
      if(!p[field].trim())p[field]=value;
      seeds[mark]=true;
    }
  }
  // Replace only the previous exact default once with the verified owner link.
  // Preserve a custom URL, deliberate clear, records, and history.  The public
  // build without the private override cannot accidentally migrate the owner.
  const personal=projects.almazaji;
  if(CC_PERSONAL_SITE&&old.personalSiteV2!==true&&ccWebUrl(personal.url)===CC_RETIRED_PERSONAL_SITE)personal.url=CC_PERSONAL_SITE;
  data.commandCenter={...old,projects,linkSeedsV1:seeds,...(CC_PERSONAL_SITE?{personalSiteV2:true}:{})};
}
function ccProject(id){return DATA.commandCenter.projects[id];}
function ccLinkLabel(def,url){
  if(def.id==='my-home'&&CC_HOME_SEED.url&&url===CC_HOME_SEED.url)return 'فتح نسخة الاختبار (Staging)';
  if(def.id==='incira-store'&&url==='https://incira.ae/')return 'فتح الموقع الرسمي';
  if(def.id==='almazaji'&&CC_PERSONAL_SITE&&url===CC_PERSONAL_SITE)return 'فتح الموقع الشخصي';
  return 'فتح التطبيق';
}
function ccRelatedLinks(id){
  return (CC_RELATED_LINKS[id]||[]).map(link=>`<a class="cc-btn" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label)}</a>`).join('');
}
function ccInternalInfo(id,url){
  return !url&&['incira-studio','incira-marketing'].includes(id)?'<small>مساحة مستقلة داخل الهب · لا يوجد تطبيق خارجي مربوط</small>':'';
}
function ccGroupItems(project, data=DATA){
  return project.workspaces.flatMap(id=>{
    const workspace=ccWorkspaces(data).find(w=>w.id===id);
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
  const p=ccProject(d.workspaces[0]), version=d.workspaces.length>1?d.workspaces.length+' أقسام مستقلة':p.version?'نسخة '+p.version:'';
  const root=d.id==='talal-hub';
  const icons={incira:'brief','my-home':'homeF','talal-hub':'homeF','uae-calendar':'cal',jamiya:'wallet',almazaji:'cam'};
  return `<article class="cc-project ${root?'cc-root':''} ${selected?'selected':''}"><button type="button" class="cc-open" data-cc-project="${esc(d.id)}" aria-expanded="${selected}"><span class="cc-mark" aria-hidden="true">${svg(icons[d.id]||'docsF',1.7)}</span><span class="cc-project-title"><b>${esc(root?'TALAL HUB':d.name)}</b><span>${esc(root?'مركز القيادة الموحد':d.description)}</span></span></button>${s.pct===null?'':`<span class="cc-status">${esc(s.done)} / ${esc(s.tasks)} مهام مكتملة · ${esc(s.pct)}%</span><progress class="cc-progress" data-cc-group="${esc(d.id)}" value="${s.pct}" max="100" aria-label="نسبة إنجاز المهام"></progress>`}${version||s.decisions?`<small>${esc([version,s.decisions?s.decisions+' موافقات':''].filter(Boolean).join(' · '))}</small>`:''}</article>`;
}
function ccTree(groups){
  const root=groups.find(d=>d.id==='talal-hub'), branches=groups.filter(d=>d.id!=='talal-hub');
  const order=['incira','my-home','uae-calendar','jamiya','almazaji'];
  const byId=new Map(branches.map(d=>[d.id,d]));
  const subscription=`<article class="cc-service"><button class="cc-open" id="subHome" type="button"><span class="cc-mark" aria-hidden="true">${svg('repeat',1.8)}</span><span class="cc-project-title"><b>الاشتراكات</b><span>الخدمات والتجديدات</span></span></button></article>`;
  return `<div class="cc-tree" aria-label="خريطة المشاريع والخدمات">${ccCard(root)}<div class="cc-tree-stem" aria-hidden="true"></div><div class="cc-projects cc-branches">${order.filter(id=>byId.has(id)).map(id=>ccCard(byId.get(id))).join('')}${subscription}${branches.filter(d=>!order.includes(d.id)).map(ccCard).join('')}</div></div>`;
}
function ccInciraNav(active){
  return `<nav class="cc-incira-nav" aria-label="أقسام INCIRA PRO">
    ${[['incira','نظرة موحدة'],['incira-pro','العمليات والطباعة'],['incira-store','المتجر'],['incira-studio','استوديو 3D'],['incira-marketing','التسويق']].map(([id,label])=>`<button type="button" class="cc-btn ${active===id?'primary':''}" aria-pressed="${active===id}" data-cc-workspace="${id}">${label}</button>`).join('')}
  </nav>`;
}
function ccInciraOverview(){
  const group=CC_PROJECTS.find(d=>d.id==='incira'), items=ccGroupItems(group), s=ccStats(items);
  const recent=[...items].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))).slice(0,20);
  const summaries=group.workspaces.map(id=>{
    const w=ccWorkspaces().find(x=>x.id===id), p=ccProject(id), st=ccStats(p.items), url=ccWebUrl(p.url), repo=ccWebUrl(p.repo);
    return `<article class="cc-item"><b>${esc(w.name)}</b><p>${esc(w.description)}</p><small>${esc(p.version||'لم تسجل نسخة')} · ${esc(p.release||'لم تسجل حالة إصدار')}</small><small>${st.tasks-st.done} مهام مفتوحة · ${st.issues} مشكلات · ${st.decisions} قرارات معلقة</small><div class="cc-toolbar"><button class="cc-btn primary" type="button" data-cc-workspace="${id}">إدارة القسم</button>${url?`<a class="cc-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(ccLinkLabel(w,url))}</a>`:''}${ccRelatedLinks(id)}${repo?`<a class="cc-btn" href="${esc(repo)}" target="_blank" rel="noopener noreferrer">GitHub</a>`:''}</div>${ccInternalInfo(id,url)}</article>`;
  }).join('');
  return `<div class="cc-detail"><div class="cc-head"><div><h3>INCIRA PRO</h3><p>العمليات والمتجر والاستوديو والتسويق</p></div><button type="button" class="cc-btn" data-cc-action="close">إغلاق</button></div>${ccInciraNav('incira')}<div class="cc-metrics">${ccMetric(s.tasks-s.done,'مهام مفتوحة')}${ccMetric(s.done,'مهام مكتملة')}${ccMetric(s.decisions,'قرارات')}${ccMetric(s.issues,'مشكلات')}</div><div class="cc-incira-areas">${summaries}</div><h3>أحدث سجلات INCIRA</h3>${recent.length?recent.map(i=>`<button type="button" class="cc-attention" data-cc-focus="${esc(i.project)}" data-cc-record="${esc(i.id)}"><span><b>${esc(i.title)}</b><small>${esc(i.projectName)} · ${esc(CC_PEOPLE[i.person]||CC_PEOPLE.unassigned)}</small></span><span class="cc-status">${esc(CC_STATUS[i.status]||'غير محدد')}</span></button>`).join(''):'<div class="cc-empty">لا توجد سجلات بعد. اختر قسماً لإضافة أول مهمة.</div>'}</div>`;
}
// The operations center is derived from the encrypted, local project records.
// It never reads the personal document/account/notes stores or sends records.
function ccOpsQueue(item){
  if(!item||item.status==='done')return '';
  if(item.cat==='decision')return 'decisions';
  if(item.status==='blocked'||item.cat==='issue')return 'monitoring';
  if(item.status==='review'||item.cat==='test')return 'development';
  if(['task','next','spec'].includes(item.cat))return 'operations';
  return '';
}
function ccOpsModel(data=DATA,today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Dubai'}),view=ccOpsView){
  const groups=ccProjects(data);
  const active=groups.flatMap(g=>ccGroupItems(g,data).map(i=>({...i,group:g.id,groupName:g.name,queue:ccOpsQueue(i),overdue:typeof i.due==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(i.due)&&i.due<today}))).filter(i=>i.queue);
  const counts=Object.fromEntries(Object.keys(CC_OPS_QUEUES).map(q=>[q,q==='all'?active.length:active.filter(i=>i.queue===q).length]));
  const priority={urgent:0,high:1,normal:2};
  const visible=active.filter(i=>(view.queue==='all'||i.queue===view.queue)&&(view.group==='all'||i.group===view.group)&&(view.person==='all'||(Object.hasOwn(CC_PEOPLE,i.person)?i.person:'unassigned')===view.person)&&(view.status==='all'||i.status===view.status)).sort((a,b)=>Number(b.status==='blocked')-Number(a.status==='blocked')||Number(b.overdue)-Number(a.overdue)||(priority[a.priority]??2)-(priority[b.priority]??2)||String(a.due||'9999').localeCompare(String(b.due||'9999'))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  return {groups,counts,visible,overdue:active.filter(i=>i.overdue).length,unassigned:active.filter(i=>!Object.hasOwn(CC_PEOPLE,i.person)||i.person==='unassigned').length};
}
function ccOpsPanel(){
  const model=ccOpsModel();
  const groups={all:'كل المشاريع',...Object.fromEntries(model.groups.map(g=>[g.id,g.name]))};
  const queues=Object.entries(CC_OPS_QUEUES).map(([q,label])=>`<button type="button" class="cc-ops-queue" aria-pressed="${ccOpsView.queue===q}" data-cc-ops-queue="${esc(q)}"><strong>${model.counts[q]}</strong><span>${esc(label)}</span></button>`).join('');
  const list=model.visible.map(i=>`<button type="button" class="cc-attention cc-ops-row" data-cc-focus="${esc(i.project)}" data-cc-record="${esc(i.id)}"><span><b>${esc(i.title)}</b><small>${esc(i.groupName)}${i.groupName===i.projectName?'':' · '+esc(i.projectName)} · ${esc(CC_PEOPLE[i.person]||CC_PEOPLE.unassigned)}</small><small>${esc(CC_CATS[i.cat]||i.cat)}${i.due?' · '+esc(i.due):''}${i.overdue?' · متأخرة':''}</small></span><span class="cc-status">${esc(CC_STATUS[i.status]||'غير محدد')}</span></button>`).join('');
  return `<section class="cc-ops" id="cc-operations" aria-label="مركز العمليات"><div class="cc-head"><h2>مركز العمليات</h2><span class="cc-label">سجلات محلية</span></div><p class="cc-label">${model.overdue} متأخرة · ${model.unassigned} دون مسؤول · لا تمثل حالة الخوادم</p><div class="cc-ops-queues" role="group" aria-label="قوائم العمل">${queues}</div><div class="cc-ops-filters"><label>المشروع<select id="cc-ops-group">${ccSelectOptions(groups,ccOpsView.group)}</select></label><label>المسؤول<select id="cc-ops-person">${ccSelectOptions({all:'كل المسؤولين',...CC_PEOPLE},ccOpsView.person)}</select></label><label>الحالة<select id="cc-ops-status">${ccSelectOptions({all:'كل الحالات',...CC_STATUS},ccOpsView.status)}</select></label></div><div class="cc-toolbar"><span class="cc-label" role="status">${model.visible.length} سجل مطابق</span><button id="cc-ops-tech" type="button" class="cc-btn">متابعة GitHub التقنية</button></div><div class="cc-ops-list">${list||'<p class="cc-empty">لا توجد سجلات عمل مطابقة للفلاتر.</p>'}</div></section>`;
}
let ccAdding=false, ccAddError='';
function ccAddForm(){
  return ccAdding?'<form id="cc-project-form" class="cc-form"><h3>إضافة مشروع مستقل</h3><label>اسم المشروع<input name="name" required maxlength="80"></label><label>وصف مختصر<input name="description" maxlength="160"></label><label>رابط التطبيق (اختياري)<input type="url" name="url" placeholder="https://"></label><label>رابط المستودع (اختياري)<input type="url" name="repo" placeholder="https://"></label><p class="cc-message" role="alert">'+esc(ccAddError)+'</p><div class="cc-toolbar"><button class="cc-btn primary" type="submit">حفظ المشروع</button><button class="cc-btn" type="button" id="cc-cancel-project">إلغاء</button></div></form>':'';
}
function ccRender(){
  if(!DATA?.commandCenter)return '';
  const groups=ccProjects(), items=groups.flatMap(d=>ccGroupItems(d)),s=ccStats(items);
  const def=ccWorkspaces().find(d=>d.id===ccView.project);
  const detail=ccView.project==='incira'?ccInciraOverview():def?ccDetail(def):'';
  return `<section class="cc" id="commandCenter" aria-label="المشاريع">${ccTree(groups)}<div id="cc-detail">${detail}</div><div class="cc-head cc-dashboard-head"><h2>متابعة المشاريع</h2><button id="cc-add-project" class="cc-btn" type="button" aria-expanded="${ccAdding}">+ مشروع</button></div><div class="cc-metrics">${ccMetric(groups.length,'المشاريع')}${ccMetric(s.tasks-s.done,'مهام مفتوحة')}${ccMetric(s.decisions,'قرارات معلقة')}${ccMetric(s.issues,'مشكلات مفتوحة')}</div>${ccAddForm()}${ccOpsPanel()}<details class="cc-fold" id="cc-technical"><summary>المتابعة التقنية · GitHub<span>قراءة فقط</span></summary>${ghPanel()}</details></section>`;
}
function ccDetail(def){
  const p=ccProject(def.id), s=ccStats(p.items);
  const visible=p.items.filter(i=>(ccView.category==='all'||i.cat===ccView.category)&&(ccView.status==='all'||i.status===ccView.status)&&[i.title,i.details,i.evidence,CC_PEOPLE[i.person]].join(' ').toLowerCase().includes(ccView.search.toLowerCase()));
  const url=ccWebUrl(p.url),repo=ccWebUrl(p.repo);
  return `<div class="cc-detail"><div class="cc-head"><div><h3>${esc(def.name)}</h3><p>${esc(def.description)}</p></div><button type="button" class="cc-btn" data-cc-action="close">إغلاق</button></div>${def.id.startsWith('incira-')?ccInciraNav(def.id):''}<div class="cc-toolbar">${url?`<a class="cc-btn primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(ccLinkLabel(def,url))}</a>`:def.id==='talal-hub'?'<button type="button" class="cc-btn primary" data-cc-action="hub">الحسابات والخدمات</button>':''}${ccRelatedLinks(def.id)}${repo?`<a class="cc-btn" href="${esc(repo)}" target="_blank" rel="noopener noreferrer">GitHub</a>`:''}<button type="button" class="cc-btn" data-cc-action="meta">${url||def.id==='talal-hub'?'إعدادات المشروع':'ربط التطبيق وإعداداته'}</button></div>${ccInternalInfo(def.id,url)}<p class="cc-label">${esc(p.release||'لم تسجل حالة إصدار')} · ${esc(ccDate(p.updatedAt))} · ${s.review} للمراجعة</p><div class="cc-message" role="status">${esc(ccView.message)}</div>${ccView.form==='meta'?ccMetaForm(p):''}<div class="cc-toolbar"><button type="button" class="cc-btn primary" data-cc-action="add">إضافة سجل</button><select id="cc-category" aria-label="نوع السجل">${ccSelectOptions({all:'جميع الأنواع',...CC_CATS},ccView.category)}</select><select id="cc-status" aria-label="حالة السجل">${ccSelectOptions({all:'جميع الحالات',...CC_STATUS},ccView.status)}</select><input type="search" id="cc-search" aria-label="بحث داخل المشروع" placeholder="بحث في السجلات" value="${esc(ccView.search)}"></div>${ccView.form==='item'?ccItemForm(p.items.find(i=>i.id===ccView.edit)):''}<div id="cc-records">${ccItems(visible)}</div><details><summary>سجل التعديلات (${p.history.length})</summary><div class="cc-log">${p.history.length?p.history.slice(0,100).map(h=>`<div>${esc(h.text)}<small> · ${esc(ccDate(h.at))}</small></div>`).join(''):'<p>لا توجد تعديلات بعد.</p>'}</div></details></div>`;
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
  const expanded=[...old.querySelectorAll('.cc-fold[open]')].map(d=>d.id);
  old.outerHTML=ccRender();for(const id of expanded){const d=document.getElementById(id);if(d)d.open=true;}ccBind();ghMount();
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
  root.querySelector('#subHome').onclick=openSubscriptions;
  // Queue/filter controls change view state only; no encrypted write.
  const opsRefresh=(key,value,focusId)=>{if(ccBusy)return;ccOpsView[key]=value;ccRefresh();if(focusId)document.getElementById(focusId)?.focus({preventScroll:true});else document.querySelector('[data-cc-ops-queue="'+value+'"]')?.focus({preventScroll:true});};
  root.querySelectorAll('[data-cc-ops-queue]').forEach(b=>b.onclick=()=>opsRefresh('queue',b.dataset.ccOpsQueue));
  for(const [key,id] of [['group','cc-ops-group'],['person','cc-ops-person'],['status','cc-ops-status']]){
    root.querySelector('#'+id).onchange=e=>opsRefresh(key,e.target.value,id);
  }
  root.querySelector('#cc-ops-tech').onclick=()=>{const panel=document.getElementById('cc-technical');if(panel){panel.open=true;panel.scrollIntoView({block:'start'});}};

  root.querySelector('#cc-add-project').onclick=()=>{if(ccBusy)return;ccAdding=!ccAdding;ccAddError='';ccRefresh();if(ccAdding)document.querySelector('#cc-project-form [name=name]')?.focus();};
  const cancel=root.querySelector('#cc-cancel-project');if(cancel)cancel.onclick=()=>{if(ccBusy)return;ccAdding=false;ccAddError='';ccRefresh();};
  const projectForm=root.querySelector('#cc-project-form');
  if(projectForm)projectForm.onsubmit=async e=>{
    e.preventDefault();if(ccBusy||!KEY||!DATA)return;
    const f=new FormData(projectForm),name=String(f.get('name')||'').trim(),description=String(f.get('description')||'').trim(),url=String(f.get('url')||'').trim(),repo=String(f.get('repo')||'').trim();
    const fail=message=>{ccAddError=message;projectForm.querySelector('[role=alert]').textContent=message;};
    if(!name||name.length>80||description.length>160||ccIsExcluded({t:name}))return fail('اسم المشروع غير صالح أو خارج نطاق المشاريع المعتمدة.');
    if(ccWorkspaces().some(d=>d.name.trim().toLowerCase()===name.toLowerCase())||ccProjects().some(d=>d.name.trim().toLowerCase()===name.toLowerCase()))return fail('هذا المشروع موجود بالفعل.');
    if((url&&!ccWebUrl(url))||(repo&&!ccWebUrl(repo)))return fail('أدخل روابط HTTP أو HTTPS صالحة.');
    const owner=DATA,before=JSON.stringify(DATA.commandCenter);ccBusy=true;
    try{
      const id='custom-'+ccNewId();
      const current=Array.isArray(DATA.commandCenter.custom)?DATA.commandCenter.custom:[];
      DATA.commandCenter.custom=[...current,{id,name,description}];
      ccMigrate(DATA);
      Object.assign(ccProject(id),{url:ccWebUrl(url),repo:ccWebUrl(repo)});
      ccLog(ccProject(id),'إضافة مشروع مستقل');
      await save();if(DATA===owner){ccReset();ccView.project=id;ccRefresh();document.getElementById('cc-detail')?.scrollIntoView({block:'start'});}
    }catch{if(DATA===owner){DATA.commandCenter=JSON.parse(before);fail('تعذر حفظ المشروع؛ لم يعتمد أي تغيير.');}}
    finally{ccBusy=false;}
  };
  root.querySelectorAll('[data-cc-project]').forEach(b=>b.onclick=()=>{if(ccBusy)return;const id=b.dataset.ccProject;ccReset();ccView.project=id;ccRefresh();document.getElementById('cc-detail')?.scrollIntoView({block:'start'});});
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
