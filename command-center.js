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
const CC_PEOPLE = {unassigned:'غير محدد',talal:'طلال',chatgpt:'ChatGPT',sara:'سلطان (Muse)',claude:'Claude Code',gemini:'Gemini'};
const CC_PRIORITY = {normal:'عادي',high:'عالي',urgent:'عاجل'};
let ccView = {project:'',category:'all',status:'all',search:'',form:'',edit:'',message:''};
let ccBusy = false;
const CC_OPS_QUEUES={all:'الكل',operations:'العمليات',monitoring:'المراقبة',development:'التطوير',decisions:'القرارات'};
const ccOpsDefaults=()=>({queue:'all',group:'all',person:'all',status:'all',continuity:'all'});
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
// Continuity is computed from explicit, local records; presence and delivery are never inferred.
const CC_WORK_MODE=Object.freeze({unclassified:'لم يُصنّف',parallel:'عمل مستقل مؤهل للتوازي',review:'مراجعة / اختبار إلزامي',owner:'قرار المالك'});
const CC_CONTINUITY=Object.freeze({ready:'جاهز للعمل',handoff:'يحتاج مسؤولاً متاحاً',gate:'بوابة إلزامية',blocked:'عائق / تبعية',classify:'يحتاج تصنيفاً'});
const CC_AVAILABILITY=Object.freeze({unknown:'غير مؤكد',available:'متاح (مُسجّل)',unavailable:'غير متاح (مُسجّل)'});
const CC_TEAM=Object.freeze(['chatgpt','claude','gemini','sara']);
const CC_AVAIL_TTL=4*60*60*1000; // Manual declaration expires; never a live connection signal.
function ccWorkMode(i){return Object.hasOwn(CC_WORK_MODE,i?.workflow?.mode)?i.workflow.mode:'unclassified';}
function ccDepIds(i){return Array.isArray(i?.workflow?.dependsOn)?i.workflow.dependsOn:null;}
function ccEffectiveMode(i){
  if(i.cat==='decision'||ccWorkMode(i)==='owner')return 'owner';
  if(i.cat==='test'||i.status==='review'||ccWorkMode(i)==='review')return 'review';
  return ccWorkMode(i);
}
function ccAvailability(data,person,now=Date.now()){
  const raw=data?.commandCenter?.teamAvailability?.[person],at=Date.parse(raw?.at||'');
  if(!CC_TEAM.includes(person)||!raw||!Object.hasOwn(CC_AVAILABILITY,raw.state)||!Number.isFinite(at)||at>now||now-at>=CC_AVAIL_TTL)return 'unknown';
  return raw.state;
}
// Dependencies refer only to record IDs in one workspace. Missing, duplicate,
// circular or malformed references fail closed. No recursive stack overflow.
function ccDependencies(item,items){
  const records=new Map();for(const i of items){if(!i||typeof i.id!=='string')continue;records.set(i.id,records.has(i.id)?null:i);}
  records.set(item.id,item); // caller separately rejects duplicate root identity
  if(items.filter(i=>i?.id===item.id).length>1)return {valid:false,complete:false};
  const seen=new Set(),visiting=new Set(),stack=[{node:item,exit:false}],limit=10000;let complete=true,steps=0;
  while(stack.length){
    if(++steps>limit)return {valid:false,complete:false};
    const {node,exit}=stack.pop();
    if(exit){visiting.delete(node.id);seen.add(node.id);continue;}
    if(visiting.has(node.id))return {valid:false,complete:false};
    if(seen.has(node.id))continue;
    visiting.add(node.id);stack.push({node,exit:true});
    const deps=ccDepIds(node);
    if(node.workflow&&(!Object.hasOwn(CC_WORK_MODE,node.workflow.mode)||!deps||deps.length>12||new Set(deps).size!==deps.length))return {valid:false,complete:false};
    for(const ref of deps||[]){
      if(typeof ref!=='string'||!ref||!records.get(ref))return {valid:false,complete:false};
      const dep=records.get(ref);
      if(dep.status!=='done'||typeof dep.evidence!=='string'||!dep.evidence.trim()||(ccEffectiveMode(dep)==='owner'&&dep.person!=='talal'))complete=false;
      stack.push({node:dep,exit:false});
    }
  }
  return {valid:true,complete};
}
function ccContinuityState(i,items,data,now=Date.now()){
  if(i.status==='done')return '';
  if(!['pending','active','review','blocked'].includes(i.status)||i.status==='blocked')return 'blocked';
  const mode=ccEffectiveMode(i),deps=ccDependencies(i,items);
  if(!deps.valid||!deps.complete)return 'blocked';
  if(mode==='owner'||mode==='review')return 'gate';
  if(mode!=='parallel'||!['task','next','issue','spec'].includes(i.cat))return 'classify';
  // Unknown availability is not actionable; an independent item can be handed
  // over only after the owner confirms the qualified replacement and checkpoint.
  return ccAvailability(data,i.person,now)==='available'?'ready':'handoff';
}
function ccWorkflowError(i,old,items,data,now=Date.now()){
  const mode=ccWorkMode(i),prior=old?ccEffectiveMode(old):'unclassified',effective=ccEffectiveMode(i);
  if(mode==='parallel'&&!['task','next','issue','spec'].includes(i.cat))return 'هذا النوع يحتاج بوابة قرار أو مراجعة، وليس عملاً مستقلاً.';
  if(mode==='parallel'&&i.status==='review')return 'المراجعة بوابة إلزامية؛ اختر تصنيف المراجعة.';
  if((prior==='owner'&&effective!=='owner')||(prior==='review'&&!['review','owner'].includes(effective)))return 'لا يمكن تخفيف بوابة إلزامية مسجّلة.';
  if(effective==='owner'&&i.workflow&&i.person!=='talal')return 'بوابة القرار محفوظة للمالك فقط.';
  if(old){
    for(const ref of ccDepIds(old)||[]){
      const dep=items.find(x=>x?.id===ref);
      if(dep&&!((ccDepIds(i)||[]).includes(ref))&&['owner','review'].includes(ccEffectiveMode(dep))&&(dep.status!=='done'||!dep.evidence||!ccDependencies(dep,items).complete||(ccEffectiveMode(dep)==='owner'&&dep.person!=='talal')))return 'لا يمكن إسقاط تبعية مراجعة أو قرار غير مكتمل.';
    }
  }
  if(i.workflow){
    const deps=ccDependencies(i,items);
    if(!deps.valid)return 'التبعيات غير صالحة: تحقق من السجلات داخل المشروع وعدم وجود دورة.';
    if(!deps.complete&&['active','done'].includes(i.status))return 'لا تبدأ أو تكمل هذا السجل قبل إكمال تبعياته بالدليل.';
    if(i.status==='done'&&effective!=='unclassified'&&!i.evidence)return 'أضف دليلاً أو نتيجة أو مرجع القرار قبل تسجيل الاكتمال.';
  }
  if(old&&old.person!==i.person&&(prior!=='unclassified'||mode!=='unclassified')){
    if(old.status==='done'||old.status==='review'||old.status==='blocked'||ccEffectiveMode(old)!=='parallel'||mode!=='parallel'||i.status!=='pending')return 'النقل يقتصر على عمل مستقل مفتوح؛ اجعل الحالة بانتظار التنفيذ قبل التسليم.';
    if(!ccDependencies(old,items).complete||!ccDependencies(i,items).complete)return 'أكمل التبعيات قبل نقل المسؤولية.';
    if(!CC_TEAM.includes(i.person)||ccAvailability(data,i.person,now)!=='available')return 'اختر عضواً متاحاً حسب آخر تسجيل يدوي قبل نقل المسؤولية.';
    if(!i.workflow?.checkpoint?.trim())return 'اكتب نقطة التسليم والخطوة التالية قبل نقل المسؤولية.';
    if(i.workflow.checkpoint===old.workflow?.checkpoint)return 'حدّث نقطة التسليم بما تم فعلاً وما بقي قبل نقل المسؤولية.';
  }
  return '';
}
function ccWorkflowForm(i,items){
  const mode=i.id?ccEffectiveMode(i):ccWorkMode(i),selected=ccDepIds(i)||[];
  const options=items.filter(x=>x?.id&&x.id!==i.id).map(x=>`<option value="${esc(x.id)}"${selected.includes(x.id)?' selected':''}>${esc(x.title)}${x.status==='done'?' (مكتمل)':''}</option>`).join('');
  const missing=selected.filter(id=>!items.some(x=>x?.id===id)).map(id=>`<option selected value="${esc(id)}">تبعية غير متاحة</option>`).join('');
  return `<fieldset class="cc-workflow-fields"><legend>استمرارية العمل</legend><label>تصنيف المهمة<select name="workflowMode">${ccSelectOptions(CC_WORK_MODE,mode)}</select></label><label>التبعيات داخل المساحة (اختياري، حتى 12)<select name="dependsOn" multiple size="3">${options}${missing}</select></label><label>نقطة التسليم والخطوة التالية<textarea name="checkpoint" maxlength="2000" placeholder="ما تم فعلاً، أين توقف العمل، وما الذي يجب فعله تالياً">${esc(i.workflow?.checkpoint||'')}</textarea></label><small>لا يرسل الهب رسائل أو يشغّل الوكلاء. نقل المسؤولية يسجّل محلياً بعد تأكيدك؛ ولا يتجاوز بوابات الأمان.</small></fieldset>`;
}
function ccAvailabilityPanel(data=DATA){
  const rows=CC_TEAM.map(person=>{const raw=data.commandCenter.teamAvailability?.[person],state=ccAvailability(data,person);return `<li><b>${esc(CC_PEOPLE[person])}</b><span>${esc(CC_AVAILABILITY[state])}${raw?.at?' · '+esc(ccDate(raw.at)):''}</span></li>`;}).join('');
  return `<details class="cc-fold cc-team" id="cc-team"><summary>حالة أعضاء الفريق <span>يدوية فقط</span></summary><p class="cc-label">التسجيل اليدوي صالح أربع ساعات؛ لا يدل على اتصال أو استلام رسالة.</p><ul class="cc-team-list">${rows}</ul><form class="cc-form" id="cc-team-form"><div class="cc-fields"><label>العضو<select name="member">${ccSelectOptions(Object.fromEntries(CC_TEAM.map(k=>[k,CC_PEOPLE[k]])),CC_TEAM[0])}</select></label><label>حالة التوفر<select name="availability">${ccSelectOptions(CC_AVAILABILITY,'unknown')}</select></label></div><button class="cc-btn primary" type="submit">تسجيل التوفر</button><p class="cc-label" role="status" id="cc-team-status"></p></form></details>`;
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
  for(const i of active)i.continuity=ccContinuityState(i,data.commandCenter.projects[i.project].items,data);
  const continuityCounts=Object.fromEntries(Object.keys(CC_CONTINUITY).map(k=>[k,active.filter(i=>i.continuity===k).length]));
  const counts=Object.fromEntries(Object.keys(CC_OPS_QUEUES).map(q=>[q,q==='all'?active.length:active.filter(i=>i.queue===q).length]));
  const priority={urgent:0,high:1,normal:2};
  const visible=active.filter(i=>(view.queue==='all'||i.queue===view.queue)&&(view.group==='all'||i.group===view.group)&&(view.person==='all'||(Object.hasOwn(CC_PEOPLE,i.person)?i.person:'unassigned')===view.person)&&(view.status==='all'||i.status===view.status)&&(!view.continuity||view.continuity==='all'||i.continuity===view.continuity)).sort((a,b)=>Number(b.status==='blocked')-Number(a.status==='blocked')||Number(b.overdue)-Number(a.overdue)||(priority[a.priority]??2)-(priority[b.priority]??2)||String(a.due||'9999').localeCompare(String(b.due||'9999'))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  return {groups,counts,continuityCounts,visible,overdue:active.filter(i=>i.overdue).length,unassigned:active.filter(i=>!Object.hasOwn(CC_PEOPLE,i.person)||i.person==='unassigned').length};
}
function ccOpsPanel(){
  const model=ccOpsModel();
  const groups={all:'كل المشاريع',...Object.fromEntries(model.groups.map(g=>[g.id,g.name]))};
  const queues=Object.entries(CC_OPS_QUEUES).map(([q,label])=>`<button type="button" class="cc-ops-queue" aria-pressed="${ccOpsView.queue===q}" data-cc-ops-queue="${esc(q)}"><strong>${model.counts[q]}</strong><span>${esc(label)}</span></button>`).join('');
  const list=model.visible.map(i=>`<button type="button" class="cc-attention cc-ops-row" data-cc-focus="${esc(i.project)}" data-cc-record="${esc(i.id)}"><span><b>${esc(i.title)}</b><small>${esc(i.groupName)}${i.groupName===i.projectName?'':' · '+esc(i.projectName)} · ${esc(CC_PEOPLE[i.person]||CC_PEOPLE.unassigned)}</small><small>${esc(CC_CATS[i.cat]||i.cat)}${i.due?' · '+esc(i.due):''}${i.overdue?' · متأخرة':''}</small><small>${esc(CC_CONTINUITY[i.continuity]||'')}</small></span><span class="cc-status">${esc(CC_STATUS[i.status]||'غير محدد')}</span></button>`).join('');
  return `<section class="cc-ops" id="cc-operations" aria-label="مركز العمليات"><div class="cc-head"><h2>مركز العمليات</h2><span class="cc-label">سجلات محلية</span></div><p class="cc-label">${model.overdue} متأخرة · ${model.unassigned} دون مسؤول · لا تمثل حالة الخوادم</p><div class="cc-ops-queues" role="group" aria-label="قوائم العمل">${queues}</div><section class="cc-continuity" aria-label="استمرارية العمل"><h3>استمرارية العمل</h3><p class="cc-label">تقييم محلي عند ${esc(ccDate(new Date().toISOString()))}</p><div class="cc-continuity-counts">${Object.entries(CC_CONTINUITY).map(([k,label])=>`<button class="cc-ops-queue" type="button" data-cc-continuity="${k}" aria-pressed="${ccOpsView.continuity===k}"><strong>${model.continuityCounts[k]}</strong><span>${esc(label)}</span></button>`).join('')}</div><button class="cc-btn" type="button" data-cc-continuity="all" aria-pressed="${ccOpsView.continuity==='all'}">عرض كل حالات الاستمرارية</button>${ccAvailabilityPanel()}</section><div class="cc-ops-filters"><label>المشروع<select id="cc-ops-group">${ccSelectOptions(groups,ccOpsView.group)}</select></label><label>المسؤول<select id="cc-ops-person">${ccSelectOptions({all:'كل المسؤولين',...CC_PEOPLE},ccOpsView.person)}</select></label><label>الحالة<select id="cc-ops-status">${ccSelectOptions({all:'كل الحالات',...CC_STATUS},ccOpsView.status)}</select></label></div><div class="cc-toolbar"><span class="cc-label" role="status">${model.visible.length} سجل مطابق</span><button id="cc-ops-tech" type="button" class="cc-btn">متابعة GitHub التقنية</button></div><div class="cc-ops-list">${list||'<p class="cc-empty">لا توجد سجلات عمل مطابقة للفلاتر.</p>'}</div></section>`;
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
  return `<div class="cc-detail"><div class="cc-head"><div><h3>${esc(def.name)}</h3><p>${esc(def.description)}</p></div><button type="button" class="cc-btn" data-cc-action="close">إغلاق</button></div>${def.id.startsWith('incira-')?ccInciraNav(def.id):''}<div class="cc-toolbar">${url?`<a class="cc-btn primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(ccLinkLabel(def,url))}</a>`:def.id==='talal-hub'?'<button type="button" class="cc-btn primary" data-cc-action="hub">الحسابات والخدمات</button>':''}${ccRelatedLinks(def.id)}${repo?`<a class="cc-btn" href="${esc(repo)}" target="_blank" rel="noopener noreferrer">GitHub</a>`:''}<button type="button" class="cc-btn" data-cc-action="meta">${url||def.id==='talal-hub'?'إعدادات المشروع':'ربط التطبيق وإعداداته'}</button></div>${ccInternalInfo(def.id,url)}<p class="cc-label">${esc(p.release||'لم تسجل حالة إصدار')} · ${esc(ccDate(p.updatedAt))} · ${s.review} للمراجعة</p><div class="cc-message" role="status">${esc(ccView.message)}</div>${ccView.form==='meta'?ccMetaForm(p):''}<div class="cc-toolbar"><button type="button" class="cc-btn primary" data-cc-action="add">إضافة سجل</button><select id="cc-category" aria-label="نوع السجل">${ccSelectOptions({all:'جميع الأنواع',...CC_CATS},ccView.category)}</select><select id="cc-status" aria-label="حالة السجل">${ccSelectOptions({all:'جميع الحالات',...CC_STATUS},ccView.status)}</select><input type="search" id="cc-search" aria-label="بحث داخل المشروع" placeholder="بحث في السجلات" value="${esc(ccView.search)}"></div>${ccView.form==='item'?ccItemForm(p.items.find(i=>i.id===ccView.edit),p.items):''}<div id="cc-records">${ccItems(visible)}</div><details><summary>سجل التعديلات (${p.history.length})</summary><div class="cc-log">${p.history.length?p.history.slice(0,100).map(h=>`<div>${esc(h.text)}<small> · ${esc(ccDate(h.at))}</small></div>`).join(''):'<p>لا توجد تعديلات بعد.</p>'}</div></details></div>`;
}
function ccMetaForm(p){
  return `<form class="cc-form" id="cc-meta-form"><label>رابط التطبيق<input name="url" type="url" placeholder="https://" value="${esc(p.url)}"></label><label>رابط المستودع<input name="repo" type="url" placeholder="https://" value="${esc(p.repo)}"></label><div class="cc-fields"><label>آخر نسخة معتمدة أو SHA<input name="version" maxlength="120" value="${esc(p.version)}"></label><label>حالة الإصدار<input name="release" maxlength="160" value="${esc(p.release)}" placeholder="اختبار / انتظار قرار طلال"></label></div><div class="cc-toolbar"><button class="cc-btn primary" type="submit">حفظ الإعدادات</button><button class="cc-btn" type="button" data-cc-action="cancel">إلغاء</button></div></form>`;
}
function ccItemForm(i={},items=[]){
  return `<form class="cc-form" id="cc-item-form"><h3>${i.id?'تعديل السجل':'إضافة سجل للمشروع'}</h3><label>العنوان<input name="title" required maxlength="200" value="${esc(i.title||'')}"></label><div class="cc-fields"><label>النوع<select name="cat">${ccSelectOptions(CC_CATS,i.cat||'task')}</select></label><label>الحالة<select name="status">${ccSelectOptions(CC_STATUS,i.status||'pending')}</select></label><label>المسؤول<select name="person">${ccSelectOptions(CC_PEOPLE,i.person||'unassigned')}</select></label><label>الأولوية<select name="priority">${ccSelectOptions(CC_PRIORITY,i.priority||'normal')}</select></label><label>الموعد<input name="due" type="date" value="${esc(i.due||'')}"></label></div><label>التفاصيل<textarea name="details" maxlength="4000">${esc(i.details||'')}</textarea></label><label>الدليل / نتيجة الاختبار / الرابط<textarea name="evidence" maxlength="2000" placeholder="سجل النتيجة الفعلية قبل إعلان الاكتمال">${esc(i.evidence||'')}</textarea></label>${ccWorkflowForm(i,items)}<div class="cc-toolbar"><button type="submit" class="cc-btn primary">حفظ السجل</button><button type="button" class="cc-btn" data-cc-action="cancel">إلغاء</button></div></form>`;
}
function ccItems(items){
  return items.length?`<div class="cc-log">${items.map(i=>`<article class="cc-item"><div class="cc-head"><b>${esc(i.title)}</b><span class="cc-status">${esc(CC_STATUS[i.status]||'غير محدد')}</span></div><small>${esc(CC_CATS[i.cat]||i.cat)} · ${esc(CC_PEOPLE[i.person]||CC_PEOPLE.unassigned)} · ${esc(CC_PRIORITY[i.priority]||CC_PRIORITY.normal)}${i.due?' · '+esc(i.due):''}</small>${i.details?`<p>${esc(i.details)}</p>`:''}${i.evidence?`<p><strong>الدليل:</strong> ${esc(i.evidence)}</p>`:''}${i.workflow?.checkpoint?`<p><strong>التسليم:</strong> ${esc(i.workflow.checkpoint)}</p>`:''}${ccWebUrl(i.evidence)?`<a href="${esc(ccWebUrl(i.evidence))}" target="_blank" rel="noopener noreferrer">فتح الدليل</a>`:''}<div class="cc-toolbar"><button type="button" class="cc-btn" data-cc-edit="${esc(i.id)}">تعديل</button><button type="button" class="cc-btn danger" data-cc-delete="${esc(i.id)}">حذف</button></div></article>`).join('')}</div>`:'<div class="cc-empty">لا توجد سجلات مطابقة.</div>';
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
  root.querySelectorAll('[data-cc-continuity]').forEach(b=>b.onclick=()=>{if(ccBusy)return;ccOpsView.continuity=b.dataset.ccContinuity;ccRefresh();document.querySelector('[data-cc-continuity="'+b.dataset.ccContinuity+'"]')?.focus({preventScroll:true});});
  const availabilityForm=root.querySelector('#cc-team-form');
  availabilityForm.onsubmit=async e=>{
    e.preventDefault();if(ccBusy||!KEY||!DATA)return;
    const f=new FormData(availabilityForm),member=String(f.get('member')),state=String(f.get('availability'));
    if(!CC_TEAM.includes(member)||!Object.hasOwn(CC_AVAILABILITY,state))return;
    const owner=DATA,original=DATA.commandCenter.teamAvailability;ccBusy=true;
    try{
      DATA.commandCenter.teamAvailability={...original,[member]:{state,at:new Date().toISOString()}};
      await save();if(DATA===owner){ccRefresh();document.getElementById('cc-team-status').textContent='تم تسجيل الحالة يدوياً.';}
    }catch{if(DATA===owner){if(original===undefined)delete DATA.commandCenter.teamAvailability;else DATA.commandCenter.teamAvailability=original;document.getElementById('cc-team-status').textContent='تعذر الحفظ؛ لم تُحدّث الحالة.';}}
    finally{ccBusy=false;}
  };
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
    root.querySelectorAll('[data-cc-delete]').forEach(b=>b.onclick=()=>{const i=p.items.find(x=>x.id===b.dataset.ccDelete);if(i&&p.items.some(x=>x!==i&&(ccDepIds(x)||[]).includes(i.id))){ccView.message='هذا السجل تبعية لسجل آخر؛ أزل الربط أولاً.';root.querySelector('.cc-message').textContent=ccView.message;return;}if(i&&!ccBusy&&confirmBox('حذف هذا السجل فقط؟'))ccPersist(p,()=>{p.items=p.items.filter(x=>x.id!==i.id);ccLog(p,'حذف: '+i.title);},'تم حذف السجل.');});
  }
  bindItems();
  root.querySelector('#cc-category').onchange=e=>{ccView.category=e.target.value;updateRecords();};
  root.querySelector('#cc-status').onchange=e=>{ccView.status=e.target.value;updateRecords();};
  root.querySelector('#cc-search').oninput=e=>{ccView.search=e.target.value;updateRecords();};
  const meta=root.querySelector('#cc-meta-form');
  if(meta)meta.onsubmit=e=>{e.preventDefault();const f=new FormData(meta);const url=String(f.get('url')).trim(),repo=String(f.get('repo')).trim();if((url&&!ccWebUrl(url))||(repo&&!ccWebUrl(repo))){ccView.message='أدخل رابط HTTP أو HTTPS صالحاً.';root.querySelector('.cc-message').textContent=ccView.message;return;}ccPersist(p,()=>{Object.assign(p,{url:ccWebUrl(url),repo:ccWebUrl(repo),version:String(f.get('version')).trim(),release:String(f.get('release')).trim()});ccLog(p,'تحديث إعدادات المشروع');},'تم حفظ الإعدادات.');};
  const form=root.querySelector('#cc-item-form');
  if(form)form.onsubmit=e=>{e.preventDefault();const f=new FormData(form),get=k=>String(f.get(k)||'').trim();const i={id:ccView.edit||ccNewId(),title:get('title'),cat:get('cat'),status:get('status'),person:get('person'),priority:get('priority'),due:get('due'),details:get('details'),evidence:get('evidence'),updatedAt:new Date().toISOString()}; if(!i.title||!Object.hasOwn(CC_CATS,i.cat)||!Object.hasOwn(CC_STATUS,i.status)||!Object.hasOwn(CC_PEOPLE,i.person)||!Object.hasOwn(CC_PRIORITY,i.priority))return; if(i.status==='done'&&['task','test','issue','decision','next'].includes(i.cat)&&!i.evidence){ccView.message='أضف دليلاً أو نتيجة أو مرجع القرار قبل تسجيل الاكتمال.';root.querySelector('.cc-message').textContent=ccView.message;form.querySelector('[name="evidence"]').focus();return;}const old=p.items.find(x=>x.id===i.id),dependsOn=f.getAll('dependsOn').map(String),checkpoint=get('checkpoint');let mode=get('workflowMode');
    if(mode==='unclassified'){if(i.cat==='decision'||(old&&ccEffectiveMode(old)==='owner'))mode='owner';else if(i.cat==='test'||i.status==='review'||(old&&ccEffectiveMode(old)==='review'))mode='review';}
    if(!Object.hasOwn(CC_WORK_MODE,mode)||dependsOn.length>12||checkpoint.length>2000)return;
    if(mode!=='unclassified'||dependsOn.length||checkpoint||old?.workflow)i.workflow={mode,dependsOn,checkpoint};
    const error=ccWorkflowError(i,old,p.items,DATA);if(error){ccView.message=error;root.querySelector('.cc-message').textContent=error;return;}
    const transfer=old&&old.person!==i.person&&(ccEffectiveMode(old)!=='unclassified'||mode!=='unclassified');
    if(transfer&&!confirmBox('تأكيد نقل المسؤولية إلى '+CC_PEOPLE[i.person]+'؟ تأكد من توقف العمل المكرر وأهلية العضو. هذا تسجيل محلي وليس إرسالاً.'))return;
    ccPersist(p,()=>{const at=p.items.findIndex(x=>x.id===i.id);if(at<0)p.items.unshift(i);else p.items[at]=i;ccLog(p,transfer?'نقل مسؤولية: '+i.title+' · '+(CC_PEOPLE[old.person]||CC_PEOPLE.unassigned)+' ← '+CC_PEOPLE[i.person]+' · '+checkpoint:(at<0?'إضافة: ':'تعديل: ')+i.title);},'تم حفظ السجل.');};
}
