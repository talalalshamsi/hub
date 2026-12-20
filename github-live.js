'use strict';
// Public, read-only monitoring. Repository selection is a fixed allowlist;
// no token, private repository name, user-entered URL, or local record is sent.
const GH_PUBLIC = Object.freeze([
  Object.freeze({id:'incira-pro',name:'INCIRA PRO',area:'العمليات والطباعة',repo:'talalalshamsi/print3d-calc'}),
  Object.freeze({id:'incira-store',name:'INCIRA Store',area:'المتجر والتسويق',repo:'talalalshamsi/incira'}),
  Object.freeze({id:'talal-hub',name:'TALAL HUB',area:'مركز القيادة',repo:'talalalshamsi/hub'})
]);
const GH_API='https://api.github.com';
const GH_WEB='https://github.com';
const GH_AUTO_MS=30*60*1000;
const GH_MANUAL_MS=5*60*1000;
const GH_HTTP_TIMEOUT_MS=12000;
const GH_MAX_RUNS=10;
function ghStateFactory(){return {entries:{},busy:false,lastAttempt:null,nextAuto:0,nextManual:0,blockedUntil:0,controller:null};}
const ghState=ghStateFactory();
function ghEsc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function ghCleanText(v,max=160){return typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';}
function ghSHA(v){return typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v)?v.toLowerCase():null;}
function ghNum(v){return Number.isSafeInteger(v)&&v>0?v:null;}
function ghDate(v){const d=typeof v==='number'||typeof v==='string'?new Date(v):null;return d&&!isNaN(d)?d.toLocaleString('ar-AE',{dateStyle:'medium',timeStyle:'short'}):'غير معروف';}
function ghError(kind,wait=0){const e=new Error(kind);e.kind=kind;e.wait=wait;return e;}
function ghRetryAt(response,now){
  const retry=response.headers?.get?.('retry-after'), reset=response.headers?.get?.('x-ratelimit-reset');
  let at=now+15*60*1000;
  if(retry){const seconds=Number(retry);if(Number.isFinite(seconds)&&seconds>0)at=now+seconds*1000;else{const parsed=Date.parse(retry);if(Number.isFinite(parsed)&&parsed>now)at=parsed;}}
  if(reset&&response.headers?.get?.('x-ratelimit-remaining')==='0'){const parsed=Number(reset)*1000;if(Number.isFinite(parsed)&&parsed>now)at=Math.max(at,parsed);}
  return at;
}
// All outbound requests are generated here. Reject every other host/path,
// credential-bearing request, redirect, and unrecognised API input.
function ghUrl(config,endpoint,sha){
  if(!GH_PUBLIC.includes(config))throw ghError('invalid');
  const base='/repos/'+config.repo;
  switch(endpoint){
    case 'commit':return GH_API+base+'/commits?per_page=1';
    case 'pulls':return GH_API+base+'/pulls?state=open&sort=updated&direction=desc&per_page=5';
    case 'issues':return GH_API+'/search/issues?q='+encodeURIComponent('repo:'+config.repo+' is:issue is:open')+'&sort=updated&order=desc&per_page=5';
    case 'ci':if(ghSHA(sha))return GH_API+base+'/actions/runs?head_sha='+sha+'&per_page='+GH_MAX_RUNS;break;
  }
  throw ghError('invalid');
}
async function ghJSON(config,endpoint,{fetchImpl,signal,clock=Date.now,sha}){
  if(signal?.aborted)throw ghError('cancelled');
  const local=new AbortController(),abort=()=>local.abort();
  signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,GH_HTTP_TIMEOUT_MS);
  try{
    let response;
    try{response=await fetchImpl(ghUrl(config,endpoint,sha),{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{Accept:'application/vnd.github+json'},signal:local.signal});}
    catch(e){throw ghError(signal?.aborted?'cancelled':'network');}
    if(signal?.aborted)throw ghError('cancelled');
    if(response.status===403||response.status===429)throw ghError('limited',ghRetryAt(response,clock()));
    if(response.status===404)throw ghError('unavailable');
    if(!response.ok)throw ghError('network');
    try{return await response.json();}catch{throw ghError(signal?.aborted?'cancelled':'invalid');}
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
function ghParseCommit(data){
  const x=Array.isArray(data)?data[0]:null;
  if(!x||!ghSHA(x.sha))throw ghError('invalid');
  return {sha:ghSHA(x.sha),message:ghCleanText(typeof x.commit?.message==='string'?x.commit.message.split('\n')[0]:''),date:typeof x.commit?.committer?.date==='string'?x.commit.committer.date:''};
}
function ghParsePulls(data){
  if(!Array.isArray(data))throw ghError('invalid');
  return data.slice(0,5).filter(x=>x&&ghNum(x.number)&&ghSHA(x.head?.sha)&&x.state==='open').map(x=>({number:x.number,title:ghCleanText(x.title),draft:x.draft===true,sha:ghSHA(x.head.sha),date:typeof x.updated_at==='string'?x.updated_at:''}));
}
function ghParseIssues(data){
  if(!data||!Array.isArray(data.items)||!Number.isSafeInteger(data.total_count)||data.total_count<0)throw ghError('invalid');
  return {count:data.total_count,incomplete:data.incomplete_results===true,items:data.items.slice(0,5).filter(x=>x&&x.state==='open'&&!x.pull_request&&ghNum(x.number)).map(x=>({number:x.number,title:ghCleanText(x.title)}))};
}
function ghParseCI(data,head){
  if(!data||!Array.isArray(data.workflow_runs)||!ghSHA(head))throw ghError('invalid');
  const matching=data.workflow_runs.filter(x=>x&&ghSHA(x.head_sha)===head&&ghNum(x.id));
  // Prefer the newest execution of each workflow. An older failed attempt must
  // not overwrite the latest successful run of the very same workflow.
  const ordered=matching.slice().sort((a,b)=>String(b.updated_at||b.created_at||'').localeCompare(String(a.updated_at||a.created_at||''))||b.id-a.id);
  const workflows=new Map();
  for(const x of ordered){const id=ghNum(x.workflow_id)||x.id;if(!workflows.has(id))workflows.set(id,x);}
  const runs=[...workflows.values()].map(x=>({id:x.id,name:ghCleanText(x.name||'CI',80),status:ghCleanText(x.status,40),conclusion:ghCleanText(x.conclusion,40),date:typeof x.updated_at==='string'?x.updated_at:''}));
  const bad=runs.some(x=>x.status==='completed'&&['failure','timed_out','action_required','startup_failure','stale'].includes(x.conclusion));
  const active=runs.some(x=>x.status!=='completed');
  const success=runs.length>0&&runs.every(x=>x.status==='completed'&&x.conclusion==='success');
  const state=!runs.length?'none':bad?'failure':active?'running':success?'success':'other';
  return {state,runs};
}
async function ghRepository(config,opts){
  const commit=ghParseCommit(await ghJSON(config,'commit',opts));
  const pulls=ghParsePulls(await ghJSON(config,'pulls',opts));
  const issues=ghParseIssues(await ghJSON(config,'issues',opts));
  const ci=ghParseCI(await ghJSON(config,'ci',{...opts,sha:commit.sha}),commit.sha);
  const latest=pulls[0]||null;
  const prCI=latest?(latest.sha===commit.sha?ci:ghParseCI(await ghJSON(config,'ci',{...opts,sha:latest.sha}),latest.sha)):null;
  return {commit,pulls,issues,ci,prCI,at:opts.clock()};
}
// A refresh cycle never modifies the parent Hub's encrypted records. A failed
// or interrupted fetch retains the previous complete public snapshot as stale.
async function ghRefresh(state,{fetchImpl,manual=false,clock=Date.now,onChange=()=>{}}={}){
  const now=clock();
  if(state.busy||now<state.blockedUntil||now<(manual?state.nextManual:state.nextAuto))return {started:false};
  state.busy=true;state.lastAttempt=now;state.nextAuto=now+GH_AUTO_MS;state.nextManual=now+GH_MANUAL_MS;
  const controller=new AbortController();state.controller=controller;
  onChange();
  try{
    for(let i=0;i<GH_PUBLIC.length;i++){
      const config=GH_PUBLIC[i],prior=state.entries[config.id]||{};
      if(controller.signal.aborted)break;
      try{
        const snapshot=await ghRepository(config,{fetchImpl,signal:controller.signal,clock});
        if(controller.signal.aborted)break;
        state.entries[config.id]={snapshot,error:null};
      }catch(e){
        const reason=e?.kind||'network';
        state.entries[config.id]={snapshot:prior.snapshot||null,error:reason,failedAt:clock()};
        if(reason==='limited'){
          state.blockedUntil=Math.max(state.blockedUntil,e.wait||clock()+15*60*1000);
          for(const pending of GH_PUBLIC.slice(i+1)){const old=state.entries[pending.id]||{};state.entries[pending.id]={snapshot:old.snapshot||null,error:'limited',failedAt:clock()};}
          break;
        }
        if(reason==='cancelled')break;
      }
      onChange();
    }
  }finally{state.busy=false;state.controller=null;onChange();}
  return {started:true};
}
function ghCIText(ci){
  return ({none:'لا تشغيل مطابق',failure:'فشل في آخر تشغيل مطابق',running:'جارٍ التحقق',success:'آخر تشغيل مطابق ناجح',other:'نتيجة تحتاج مراجعة'})[ci?.state]||'غير معروف';
}
function ghErrorText(reason){return ({limited:'GitHub قيّد الطلبات مؤقتًا',unavailable:'غير متاح للعامة',network:'تعذر الاتصال',invalid:'تعذر قراءة استجابة GitHub',cancelled:'توقف التحديث'})[reason]||'لم يُحدّث بعد';}
function ghRunLinks(config,ci){
  if(!ci?.runs?.length)return '';
  return ci.runs.slice(0,3).map(x=>`<a class="gh-ci-link" href="${GH_WEB}/${config.repo}/actions/runs/${x.id}" target="_blank" rel="noopener noreferrer">${ghEsc(x.name)} · ${ghEsc(x.conclusion||x.status||'غير معروف')}</a>`).join('');
}
function ghRepoCard(config,entry){
  const s=entry?.snapshot;
  const err=entry?.error;
  const stale=!!s&&(!!err||Date.now()-s.at>=GH_AUTO_MS);
  if(!s)return `<article class="gh-live-card"><b>${ghEsc(config.name)}</b><small>${ghEsc(config.area)}</small><p>${ghEsc(err?ghErrorText(err):ghState.busy?'جارٍ التحديث…':'لم يُحدّث بعد')}</p><a href="${GH_WEB}/${config.repo}" target="_blank" rel="noopener noreferrer">المستودع</a></article>`;
  const recent=s.pulls[0];
  return `<article class="gh-live-card"><div class="gh-live-card-head"><div><b>${ghEsc(config.name)}</b><small>${ghEsc(config.area)}</small></div><span class="gh-status ${stale?'warn':'fresh'}">${stale?'آخر بيانات محفوظة':'تم الجلب'}</span></div><small>وقت الجلب: ${ghEsc(ghDate(s.at))}</small>${err?`<p class="gh-warning">${ghEsc(ghErrorText(err))} · البيانات ليست لحظية</p>`:''}<div class="gh-commit"><span>آخر تعديل في الفرع الافتراضي</span><a href="${GH_WEB}/${config.repo}/commit/${s.commit.sha}" target="_blank" rel="noopener noreferrer">${ghEsc(s.commit.sha.slice(0,7))}</a><p>${ghEsc(s.commit.message||'—')}</p><small>${ghEsc(ghDate(s.commit.date))}</small></div><div class="gh-result ${s.ci.state}">${ghEsc(ghCIText(s.ci))}</div>${ghRunLinks(config,s.ci)}<div class="gh-pr-block"><span>أحدث طلب سحب مفتوح</span>${recent?`<a href="${GH_WEB}/${config.repo}/pull/${recent.number}" target="_blank" rel="noopener noreferrer">#${recent.number} · ${ghEsc(recent.title||'طلب سحب')}</a><small>${recent.draft?'مسودة للمراجعة':'مفتوح'} · ${ghEsc(recent.sha.slice(0,7))}</small><div class="gh-result ${s.prCI?.state||'none'}">CI: ${ghEsc(ghCIText(s.prCI))}</div>${ghRunLinks(config,s.prCI)}`:'<small>لم يرجع GitHub طلبات سحب مفتوحة</small>'}</div><details data-gh-detail="${config.id}:pulls"><summary>طلبات السحب الأخيرة (${s.pulls.length})</summary>${s.pulls.map(p=>`<a class="gh-item-link" href="${GH_WEB}/${config.repo}/pull/${p.number}" target="_blank" rel="noopener noreferrer">#${p.number} · ${ghEsc(p.title||'طلب سحب')}${p.draft?' · مسودة':''}</a>`).join('')||'<small>لا توجد نتائج</small>'}</details><details data-gh-detail="${config.id}:issues"><summary>قضايا مفتوحة: ${s.issues.incomplete?'نتيجة غير مكتملة':s.issues.count}</summary>${s.issues.items.map(i=>`<a class="gh-item-link" href="${GH_WEB}/${config.repo}/issues/${i.number}" target="_blank" rel="noopener noreferrer">#${i.number} · ${ghEsc(i.title||'قضية')}</a>`).join('')||'<small>لا توجد نتائج في الصفحة المسترجعة</small>'}</details><a href="${GH_WEB}/${config.repo}" target="_blank" rel="noopener noreferrer">المستودع</a></article>`;
}
function ghPanel(){
  const now=Date.now(),limited=now<ghState.blockedUntil,manualWait=now<ghState.nextManual;
  return `<section id="cc-github-live" class="gh-live" aria-label="متابعة GitHub"><div class="gh-live-head"><div><h3>متابعة GitHub</h3><p>تحديث تلقائي للمستودعات العامة كل 30 دقيقة أثناء فتح اللوحة</p></div><button type="button" class="cc-btn" id="gh-refresh" ${ghState.busy||limited||manualWait?'disabled':''}>${ghState.busy?'جارٍ التحديث…':'تحديث الآن'}</button></div>${limited?`<p class="gh-warning">تقييد مؤقت؛ المحاولة التالية بعد ${ghEsc(ghDate(ghState.blockedUntil))}</p>`:manualWait&&!ghState.busy?`<small>التحديث اليدوي التالي بعد ${ghEsc(ghDate(ghState.nextManual))}</small>`:''}<div class="gh-live-grid">${GH_PUBLIC.map(config=>ghRepoCard(config,ghState.entries[config.id])).join('')}</div><div class="gh-private"><b>MY HOME 360</b><p>المستودع خاص؛ تعرض بياناته اليدوية من قسم المشروع. لا تُرسل مفاتيح أو بيانات خاصة إلى GitHub.</p><button type="button" class="cc-btn" id="gh-home-manual">متابعة المشروع</button></div><small>نتائج CI مرتبطة بالرأس المحدد فقط؛ النسخة المنشورة والقرار النهائي منفصلان. بيانات القضايا من فهرس GitHub.</small></section>`;
}
function ghBindControls(){
  const refresh=document.getElementById('gh-refresh');
  if(refresh)refresh.onclick=()=>void ghUpdate(true);
  const home=document.getElementById('gh-home-manual');
  if(home)home.onclick=()=>{const b=document.querySelector('[data-cc-project="my-home"]');if(b)b.click();};
}
function ghRenderLive(){
  const root=document.getElementById('cc-github-live');
  if(root){
    const open=new Set([...root.querySelectorAll('details[open][data-gh-detail]')].map(d=>d.dataset.ghDetail));
    root.outerHTML=ghPanel();
    document.querySelectorAll('#cc-github-live details[data-gh-detail]').forEach(d=>{if(open.has(d.dataset.ghDetail))d.open=true;});
    ghBindControls();
  }
}
async function ghUpdate(manual=false){
  if(document.hidden||!document.getElementById('cc-github-live'))return;
  await ghRefresh(ghState,{fetchImpl:(u,o)=>fetch(u,o),manual,onChange:ghRenderLive});
}
function ghMount(){
  ghBindControls();
  if(document.getElementById('cc-github-live')&&!document.hidden)void ghUpdate();
}
function ghSuspend(){ghState.controller?.abort();}
if(typeof document!=='undefined'){
  document.addEventListener('visibilitychange',()=>{if(document.hidden)ghSuspend();else ghMount();});
  setInterval(()=>{if(!document.hidden&&document.getElementById('cc-github-live')){ghRenderLive();ghMount();}},60000);
}
