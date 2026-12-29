/* TALAL SUBSCRIPTIONS uses Hub's existing encrypted DATA/save boundary. */
const SUB=globalThis.HubSubscriptions;
const SUB_GROUPS={personal:'شخصي',incira:'INCIRA',other:'مشاريع أخرى'};
const SUB_CYCLES={weekly:'أسبوعي',monthly:'شهري',yearly:'سنوي'};
const SUB_STATUSES={active:'نشط',trial:'تجربة مجانية',stopped:'متوقف'};
let subMonth=null,subDay='',subGroup='all',subBusy=false;
const subFmt=(n,c)=>n===null||c===null?'مبلغ غير مسجل':esc(SUB.money(n,c));
const subList=()=>DATA.subscriptions;
const subValid=()=>subList().flatMap(x=>{try{return [SUB.validate(x)]}catch{return []}});
function openSubscriptions(){
  let t=SUB.date(SUB.today());subMonth=[t.getUTCFullYear(),t.getUTCMonth()];subDay='';subGroup='all';
  TAB='subscriptions';editMode=false;query='';render();window.scrollTo(0,0);
}
function subSummaryBlock(title,totals,key){
  return '<div class="sub-stat"><small>'+title+'</small><strong>'+ (Object.entries(totals).map(([c,v])=>'<span>'+subFmt(v[key],c)+'</span>').join('')||'—')+'</strong></div>';
}
function pageSubscriptions(){
  const today=SUB.today();
  if(!subMonth){const t=SUB.date(today);subMonth=[t.getUTCFullYear(),t.getUTCMonth()];}
  const [y,m]=subMonth,[from,to]=SUB.monthBounds(y,m);
  const all=subValid(), list=all.filter(s=>subGroup==='all'||s.group===subGroup);
  const events=SUB.occurrences(list,from,to), totals=SUB.totals(events);
  const yearEvents=SUB.occurrences(list,y+'-01-01',y+'-12-31');
  const yearTotals=SUB.totals(yearEvents);
  const unknownPayments=yearEvents.filter(e=>e.paid&&e.amount===null).length;
  const first=SUB.date(from).getUTCDay(),n=SUB.date(to).getUTCDate();
  const selected=subDay?events.filter(e=>e.date===subDay):events;
  const future=SUB.occurrences(list,today,SUB.addDays(today,366)).filter(e=>!e.paid).slice(0,3);
  const calCells=Array.from({length:Math.ceil((first+n)/7)*7},(_,i)=>{
    const day=i-first+1;if(day<=0||day>n)return '<span class="sub-blank" aria-hidden="true"></span>';
    const d=from.slice(0,8)+String(day).padStart(2,'0'),es=events.filter(e=>e.date===d), unpaid=es.filter(e=>!e.paid).length;
    return '<button class="sub-day '+(d===today?'today ':'')+(d===subDay?'picked':'')+'" data-subday="'+d+'" aria-pressed="'+(d===subDay)+'" aria-label="'+esc(arDate(d)+(es.length?'، '+es.length+' مواعيد':'')+(unpaid?'، '+unpaid+' غير مدفوعة':''))+'"><b>'+AR(day)+'</b>'+(es.length?'<span class="sub-dot '+(unpaid?'':'paid')+'">'+AR(es.length)+'</span>':'')+'</button>';
  }).join('');
  const eventRow=e=>'<div class="sub-event"><button class="sub-event-main" data-subedit="'+esc(e.sub.id)+'"><b>'+esc(e.sub.name)+'</b><small>'+esc(arDate(e.date))+' · '+esc(SUB_GROUPS[e.sub.group])+(e.sub.status==='trial'?' · تجربة':'')+'</small><strong>'+subFmt(e.amount,e.currency)+'</strong></button><button class="sub-pay '+(e.paid?'done':'')+'" data-subpay="'+esc(e.sub.id)+'" data-occurrence="'+e.date+'" aria-label="'+(e.paid?'التراجع عن تأكيد الدفع: ':'تأكيد الدفع: ')+esc(e.sub.name)+'">'+(e.paid?'✓ مدفوع':'تم الدفع')+'</button></div>';
  $app.innerHTML=`<div class="page subs-page">
    ${pageHeader('اشتراكاتي','<button class="org-action" id="subAdd">+ اشتراك</button>','التجديدات والمصاريف','<button class="link" id="subBack">‹ الحسابات</button>')}
    <div class="seg"><button class="${subGroup==='all'?'on':''}" data-subgroup="all">الكل</button>${Object.entries(SUB_GROUPS).map(([k,v])=>'<button class="'+(subGroup===k?'on':'')+'" data-subgroup="'+k+'">'+v+'</button>').join('')}</div>
    <div class="sub-stats">${subSummaryBlock('متوقع خلال الشهر',totals,'planned')}${subSummaryBlock('متبقي غير مؤكد الدفع',totals,'remaining')}${subSummaryBlock('دفعات مؤكدة',totals,'paid')}${subSummaryBlock('متوقع خلال السنة',yearTotals,'planned')}</div>
    ${unknownPayments?'<p class="foot">في '+AR(unknownPayments)+' دفعات سابقة خلال السنة بدون مبلغ مسجل، ما حسبنا قيمتها في الإجماليات.</p>':''}
    <div class="card sub-calendar">
      <div class="sub-month"><button id="subPrev" aria-label="الشهر السابق">‹</button><strong>${esc(new Intl.DateTimeFormat('ar-AE',{month:'long',year:'numeric',timeZone:'UTC'}).format(SUB.date(from)))}</strong><button id="subNext" aria-label="الشهر التالي">›</button></div>
      <label class="sub-compact-day">اختيار يوم من الشهر<select id="subDayPicker">
      <option value="" ${subDay?'':'selected'}>كل مواعيد الشهر</option>
      ${Array.from({length:n},(_,i)=>{const d=from.slice(0,8)+String(i+1).padStart(2,'0'),count=events.filter(e=>e.date===d).length;return '<option value="'+d+'" '+(d===subDay?'selected':'')+'>'+esc(arDate(d)+(count?' · '+AR(count)+' مواعيد':''))+'</option>'}).join('')}
    </select></label>
    <div class="sub-week">${['أحد','اثن','ثلا','أرب','خمي','جمع','سبت'].map(d=>'<span>'+d+'</span>').join('')}</div>
      <div class="sub-grid">${calCells}</div>
      <button class="link sub-all" id="subAll">عرض كل مواعيد الشهر</button>
    </div>
    <div class="grp"><div class="gh lg"><h2>${subDay?esc(arDate(subDay)):'مواعيد الشهر'}</h2></div><div class="card">${selected.map(eventRow).join('')||'<div class="empty">ما في تجديدات مسجلة</div>'}</div></div>
    <div class="grp"><div class="gh lg"><h2>التجديدات القادمة</h2></div><div class="card">${future.map(e=>'<button class="row" data-subedit="'+esc(e.sub.id)+'">'+tile({k:'repeat',c:'var(--purple)'})+'<span class="tx"><b>'+esc(e.sub.name)+'</b><small>'+esc(arDate(e.date))+' · '+subFmt(e.amount,e.currency)+'</small></span><span class="end">'+svg('chev',2.2)+'</span></button>').join('')||'<div class="empty">لا توجد تجديدات قادمة</div>'}</div></div>
    <div class="grp"><div class="gh lg"><h2>جميع الاشتراكات</h2></div><div class="card">${list.map(s=>'<button class="row" data-subedit="'+esc(s.id)+'">'+tile({k:'repeat',c:s.status==='stopped'?'var(--gray)':'var(--purple)'})+'<span class="tx"><b>'+esc(s.name)+'</b><small>'+esc(SUB_CYCLES[s.cycle])+' · '+esc(SUB_STATUSES[s.status])+' · '+esc(SUB_GROUPS[s.group])+'</small></span><span class="end">'+subFmt(s.amount,s.currency)+'</span></button>').join('')||'<div class="empty">ضيف أول اشتراك عشان تبدأ</div>'}</div></div>
    <div class="card"><button class="row" id="subExport">${tile({k:'cal',c:'var(--blue)'})}<span class="tx"><b>تصدير تجديدات 12 شهر للآيفون</b><small>تنبيه قبل أسبوع وقبل يوم</small></span><span class="end">${svg('chev',2.2)}</span></button></div>
    <p class="foot">الحفظ مشفّر ضمن الهب. المبالغ المتوقعة تقديرية حسب بياناتك، وليست خصماً من حسابك. لا يتم تنفيذ أي دفع أو إلغاء فعلي للخدمة.</p>
  </div>`;
  const by=id=>document.getElementById(id);
  by('subBack').onclick=()=>{TAB='accounts';render();};
  by('subAdd').onclick=()=>editSubscription();
  by('subPrev').onclick=()=>subMove(-1);by('subNext').onclick=()=>subMove(1);
  by('subAll').onclick=()=>{subDay='';render();document.getElementById('subAll')?.focus({preventScroll:true});};
  by('subDayPicker').onchange=e=>{subDay=e.target.value;render();document.getElementById('subDayPicker')?.focus({preventScroll:true});};
  by('subExport').onclick=()=>{
    const e=SUB.occurrences(list,today,SUB.addDays(today,366)).filter(x=>!x.paid);
    if(!e.length)return alertSheet('ما في تجديدات للتصدير.');
    downloadFile('talal-subscriptions.ics',SUB.calendar(e),'text/calendar');
    alertSheet('افتح الملف في التقويم لتفعيل التنبيهات. إذا غيّرت اشتراك، حدّث المواعيد في التقويم يدوياً أو استورد الملف في تقويم مخصص بعد حذف المواعيد القديمة. راجع الخصوصية قبل مشاركة الملف.');
  };
  $app.querySelectorAll('[data-subgroup]').forEach(b=>b.onclick=()=>{subGroup=b.dataset.subgroup;subDay='';render();});
  $app.querySelectorAll('[data-subday]').forEach(b=>b.onclick=()=>{const day=b.dataset.subday;subDay=subDay===day?'':day;render();$app.querySelector('[data-subday="'+day+'"]')?.focus({preventScroll:true});});
  $app.querySelectorAll('[data-subedit]').forEach(b=>b.onclick=()=>editSubscription(b.dataset.subedit));
  $app.querySelectorAll('[data-subpay]').forEach(b=>b.onclick=async()=>{
    const x=subValid().find(s=>s.id===b.dataset.subpay);if(!x)return;
    const d=b.dataset.occurrence, paid=x.paid.includes(d);
    if(!paid&&d>today&&!confirmBox('الموعد في المستقبل. هل تم دفعه فعلاً؟'))return;
    b.disabled=true;const next=SUB.markPaid(x,d,!paid);
    if(await subSave(next))render();else b.disabled=false;
  });
}
function subMove(n){
  const d=new Date(Date.UTC(subMonth[0],subMonth[1]+n,1));
  if(d.getUTCFullYear()<1900||d.getUTCFullYear()>9997)return;
  subMonth=[d.getUTCFullYear(),d.getUTCMonth()];subDay='';render();
}
async function subSave(value){
  if(!DATA||!KEY||subBusy)return false;
  subBusy=true;
  const before=DATA.subscriptions, owner=DATA;
  DATA.subscriptions=before.some(x=>x.id===value.id)?before.map(x=>x.id===value.id?value:x):[...before,value];
  try{await save();return DATA===owner;}
  catch(e){if(DATA===owner)DATA.subscriptions=before;alertSheet('تعذّر الحفظ. لم يتغير الاشتراك.');return false;}
  finally{subBusy=false;}
}
function editSubscription(id){
  const old=id?subValid().find(x=>x.id===id):null;
  if(id&&!old)return;
  const x=old||{id:crypto.randomUUID(),name:'',amount:'',currency:'AED',cycle:'monthly',date:SUB.today(),status:'active',group:subGroup==='all'?'personal':subGroup,url:'',paid:[]};
  const opts=(o,v)=>Object.entries(o).map(([k,n])=>'<option value="'+esc(k)+'" '+(k===v?'selected':'')+'>'+esc(n)+'</option>').join('');
  const saving=old&&old.status!=='stopped'?SUB.totals(SUB.occurrences([old],SUB.today(),SUB.addDays(SUB.today(),365)))[old.currency]?.remaining:0;
  const s=sheet(sbar('إلغاء',old?'تعديل اشتراك':'اشتراك جديد','حفظ')+`<div class="card sub-form">
    <div class="field"><label for="subName">اسم الخدمة</label><input id="subName" maxlength="100" value="${esc(x.name)}" placeholder="مثلاً ChatGPT"></div>
    <div class="field"><label for="subAmount">المبلغ</label><input id="subAmount" type="number" inputmode="decimal" min="0" max="1000000" step="0.001" value="${esc(x.amount)}" placeholder="0.00"></div>
    <div class="field"><label for="subCurrency">العملة</label><select id="subCurrency">${opts(Object.fromEntries(SUB.currencies.map(v=>[v,v])),x.currency)}</select></div>
    <div class="field"><label for="subCycle">التكرار</label><select id="subCycle">${opts(SUB_CYCLES,x.cycle)}</select></div>
    <div class="field"><label for="subDate">أول تجديد</label><input id="subDate" type="date" min="1900-01-01" max="9997-12-31" value="${esc(x.date)}"></div>
    <div class="field"><label for="subStatus">الحالة</label><select id="subStatus">${opts(SUB_STATUSES,x.status)}</select></div>
    <div class="field"><label for="subGroup">التصنيف</label><select id="subGroup">${opts(SUB_GROUPS,x.group)}</select></div>
    <div class="field"><label for="subUrl">رابط الإدارة</label><input id="subUrl" type="url" dir="ltr" value="${esc(x.url)}" placeholder="https://"></div>
    </div>${old&&old.status!=='stopped'?'<div class="card sub-stat"><small>توفير متوقع لو أوقفت التجديدات خلال 12 شهراً</small><strong>'+subFmt(saving||0,old.currency)+'</strong></div>':''}<p class="foot">للتجربة المجانية اكتب سعر التجديد وتاريخ انتهاء التجربة. لتوقف التوقعات اختر «متوقف» بعد إيقاف الخدمة لدى مزودها.</p><p class="sub-error" id="subError" role="alert"></p>${old&&old.url?'<div class="card"><button class="row" id="subOpenUrl"><span class="tx"><b>فتح موقع إدارة الاشتراك</b></span></button></div>':''}`);
  const q=id=>s.querySelector('#'+id);
  q('sNo').onclick=closeSheet;
  if(q('subOpenUrl'))q('subOpenUrl').onclick=()=>openUrl(x.url);
  q('sOk').onclick=async()=>{
    q('subError').textContent='';
    try{
      if(q('subAmount').value.trim()==='')throw Error('اكتب المبلغ المتوقع');
      const v=SUB.validate({...x,name:q('subName').value,amount:Number(q('subAmount').value),currency:q('subCurrency').value,cycle:q('subCycle').value,date:q('subDate').value,status:q('subStatus').value,group:q('subGroup').value,url:q('subUrl').value});
      if(old&&(old.date!==v.date||old.cycle!==v.cycle)&&old.paid.length&&!confirmBox('تغيير دورة التجديد قد يغير التوقعات. تبقى الدفعات السابقة مسجلة. تكمل؟'))return;
      q('sOk').disabled=true;
      if(await subSave(v)){closeSheet();const d=SUB.date(v.date);subMonth=[d.getUTCFullYear(),d.getUTCMonth()];subDay='';if(subGroup!=='all')subGroup=v.group;render();}
      else q('sOk').disabled=false;
    }catch(e){q('subError').textContent=e.message||'راجع البيانات';q('sOk').disabled=false;}
  };
}
