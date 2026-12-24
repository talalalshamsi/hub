/* Calendar math in civil dates (no local DST or UTC date shift). */
(function(root){
  'use strict';
  const DAY=86400000;
  const currencies=['AED','USD','EUR','GBP','SAR','OMR','KWD','BHD','QAR','INR','EGP','JPY','CAD','AUD','CHF'];
  const groups=['personal','incira','other'];
  const cycles=['weekly','monthly','yearly'];
  const statuses=['active','trial','stopped'];
  const iso=d=>d.toISOString().slice(0,10);
  const create=(y,m,d)=>new Date(Date.UTC(y,m,d));
  function date(value){
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('تاريخ غير صحيح');
    const [y,m,d]=value.split('-').map(Number), t=create(y,m-1,d);
    if(y<1900||y>9998||iso(t)!==value)throw Error('تاريخ غير صحيح');
    return t;
  }
  function today(now=new Date()){
    return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  }
  const monthBounds=(y,m)=>[iso(create(y,m,1)),iso(create(y,m+1,0))];
  function addDays(d,n){const t=date(d);return iso(new Date(+t+n*DAY));}
  function dateAt(anchor,n,cycle){
    const a=date(anchor);
    if(cycle==='weekly')return iso(new Date(+a+n*7*DAY));
    const m=a.getUTCMonth()+n*(cycle==='yearly'?12:1), y=a.getUTCFullYear();
    return iso(create(y,m,Math.min(a.getUTCDate(),create(y,m+1,0).getUTCDate())));
  }
  const validAmount=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1000000&&Math.abs(n*1000-Math.round(n*1000))<=1e-5;
  function validate(input){
    const x={...input,name:String(input.name??'').trim(),url:String(input.url??'').trim(),paid:Array.isArray(input.paid)?[...new Set(input.paid.filter(v=>{try{date(v);return true}catch{return false}}))]:[]};
    if(!x.name||x.name.length>100)throw Error('اكتب اسم الخدمة (حتى 100 حرف)');
    if(!validAmount(x.amount))throw Error('اكتب مبلغاً من 0 إلى مليون، بثلاث خانات عشرية كحد أقصى');
    date(x.date);
    if(!currencies.includes(x.currency)||!groups.includes(x.group)||!cycles.includes(x.cycle)||!statuses.includes(x.status))throw Error('اختيار غير صحيح');
    if(typeof x.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(x.id))throw Error('معرّف غير صحيح');
    if(x.url){let u;try{u=new URL(x.url)}catch{throw Error('رابط غير صحيح')};if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('استخدم رابط موقع آمن بدون بيانات دخول');}
    // Snapshot legacy date-only payments before applying subsequent plan edits.
    // Earlier versions did not record the historical amount: the current plan is
    // the only available fallback for those records.
    x.paymentDetails=Object.fromEntries(x.paid.map(d=>{
      const saved=input.paymentDetails?.[d];
      const payment=saved&&validAmount(saved.amount)&&currencies.includes(saved.currency)
        ? {amount:saved.amount,currency:saved.currency}
        : {amount:x.amount,currency:x.currency};
      return [d,payment];
    }));
    return x;
  }
  function markPaid(input,d,isPaid){
    date(d);
    const x=validate(input);
    if(isPaid){
      if(!x.paid.includes(d)){
        x.paid.push(d);
        x.paymentDetails[d]={amount:x.amount,currency:x.currency};
      }
    }else{
      x.paid=x.paid.filter(v=>v!==d);
      delete x.paymentDetails[d];
    }
    return x;
  }
  function dates(s,from,to){
    if(s.status==='stopped')return [];
    const a=date(s.date), f=date(from), t=date(to);
    if(f>t||a>t)return [];
    if(!cycles.includes(s.cycle))return [];
    let n=0;
    if(s.cycle==='weekly')n=Math.max(0,Math.ceil((+f-+a)/(7*DAY)));
    else{
      const months=(f.getUTCFullYear()-a.getUTCFullYear())*12+f.getUTCMonth()-a.getUTCMonth();
      n=Math.max(0,Math.floor(months/(s.cycle==='yearly'?12:1)));
    }
    const out=[];
    for(let d=dateAt(s.date,n,s.cycle);d<=to;d=dateAt(s.date,++n,s.cycle)){
      if(d>=from)out.push(d);
    }
    return out;
  }
  function occurrences(list,from,to){
    const out=[];
    for(const raw of list){
      let s;try{s=validate(raw)}catch{continue;}
      const ds=[...new Set([...(s.status==='stopped'?[]:dates(s,from,to)),...s.paid.filter(d=>d>=from&&d<=to)])];
      ds.forEach(d=>{
        const paid=s.paid.includes(d), value=paid?s.paymentDetails[d]:s;
        out.push({sub:s,date:d,paid,amount:value.amount,currency:value.currency});
      });
    }
    return out.sort((a,b)=>a.date.localeCompare(b.date)||a.sub.name.localeCompare(b.sub.name));
  }
  function totals(events){
    const acc={};
    for(const e of events){const v=acc[e.currency]??={planned:0,paid:0,remaining:0};v.planned+=Math.round(e.amount*1000);v[e.paid?'paid':'remaining']+=Math.round(e.amount*1000);}
    for(const v of Object.values(acc))for(const k of Object.keys(v))v[k]/=1000;
    return acc;
  }
  function money(amount,currency){return new Intl.NumberFormat('ar-AE',{style:'currency',currency,maximumFractionDigits:3}).format(amount);}
  const icsEscape=s=>String(s).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/[;,]/g,m=>'\\'+m);
  function foldLine(line){
    const encoder=new TextEncoder();let chunk='',out=[];
    for(const ch of line){if(encoder.encode(chunk+ch).length>75){out.push(chunk);chunk=' '+ch}else chunk+=ch;}
    out.push(chunk);return out.join('\r\n');
  }
  function calendar(events,now=new Date()){
    const stamp=now.toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//TALAL HUB//Subscriptions//AR','CALSCALE:GREGORIAN'];
    for(const e of events.filter(e=>!e.paid&&e.sub.status!=='stopped')){
      const day=e.date.replace(/-/g,''),end=addDays(e.date,1).replace(/-/g,''),title=icsEscape('تجديد '+e.sub.name);
      lines.push('BEGIN:VEVENT','UID:'+e.sub.id+'-'+day+'@hub-subscriptions','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+day,'DTEND;VALUE=DATE:'+end,'SUMMARY:'+title,'DESCRIPTION:'+icsEscape(money(e.amount,e.currency)+' — موعد متوقع، لا يمثل خصماً مؤكداً'));
      for(const trigger of ['-P7D','-P1D'])lines.push('BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+title,'TRIGGER:'+trigger,'END:VALARM');
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');return lines.map(foldLine).join('\r\n')+'\r\n';
  }
  const api={currencies,groups,cycles,statuses,date,today,monthBounds,addDays,validate,markPaid,dates,occurrences,totals,money,calendar};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.HubSubscriptions=api;
})(typeof globalThis!=='undefined'?globalThis:this);
