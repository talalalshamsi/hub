'use strict';
// Organization helpers; data stays in the existing encrypted vault.
const HubOrganization = (() => {
  const NOTE_CATEGORIES = Object.freeze({personal:'شخصية',work:'عمل',ideas:'أفكار',other:'أخرى'});
  const DOC_CATEGORIES = Object.freeze({personal:'شخصية',business:'تجارية',family:'عائلية',other:'أخرى'});
  const SOCIAL_DEFAULTS = Object.freeze([
    {t:'إنستغرام',s:'@almazaji',u:'https://www.instagram.com/almazaji/'},
    {t:'تيك توك',s:'@almazaji',u:'https://www.tiktok.com/@almazaji'},
    {t:'Threads',s:'@almazaji',u:'https://www.threads.net/@almazaji'},
    {t:'X',s:'@talalalshamisi',u:'https://x.com/talalalshamisi'}
  ]);
  const INCIRA_DEFAULTS = Object.freeze([
    {t:'الموقع',s:'incira.ae',u:'https://incira.ae/'},
    {t:'إنستغرام',s:'@incira.ae',u:'https://www.instagram.com/incira.ae/'},
    {t:'تيك توك',s:'بانتظار تأكيد الحساب',u:''},
    {t:'إعلانات تيك توك',s:'',u:'https://ads.tiktok.com'}
  ]);
  const text = v => typeof v==='string'?v:'';
  const match = (query, ...fields) => fields.map(text).join(' ').toLocaleLowerCase().includes(text(query).trim().toLocaleLowerCase());
  const sameUrl = (a,b) => text(a).replace(/\/+$/,'')===b.replace(/\/+$/,'');
  const initialDocCategory = (d,memberIndex) => /تجار|رخصة محل|شركة|منشأة/i.test(text(d.t))?'business':memberIndex>0?'family':'personal';
  function dateValid(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(text(value)))return false;
    const d=new Date(value+'T00:00:00Z');
    return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===value;
  }
  function migrate(data){
    if(!Array.isArray(data.noteCards))data.noteCards=[];
    data.members.forEach((m,mi)=>m.docs.forEach(d=>{
      if(!Object.hasOwn(DOC_CATEGORIES,d.category))d.category=initialDocCategory(d,mi);
    }));
    if(data.organizationV97!==true){
      for(const entry of data.sections.taraf){
        // Only replace the original shipped URL + description; never a custom URL or text.
        if(entry.t==='الموقع'&&sameUrl(entry.u,'https://talalalshamsi.github.io/taraf/')&&entry.s==='talalalshamsi.github.io/taraf')
          Object.assign(entry,INCIRA_DEFAULTS[0]);
        if(entry.t==='إنستغرام'&&sameUrl(entry.u,'https://www.instagram.com/tarafdesign9/')&&entry.s==='@tarafdesign9')
          Object.assign(entry,INCIRA_DEFAULTS[1]);
        if(entry.t==='تيك توك'&&sameUrl(entry.u,'https://www.tiktok.com/@tarafdesign9')&&entry.s==='@tarafdesign9')
          Object.assign(entry,INCIRA_DEFAULTS[2]);
      }
      // Initial empty social section only; do not disturb user-created account lists.
      if(!data.sections.social.length)data.sections.social.push(...SOCIAL_DEFAULTS.map(x=>({...x})));
      data.organizationV97=true;
    }
  }
  function validNote(n){
    return n&&typeof n==='object'&&typeof n.id==='string'&&n.id.length>0&&
      typeof n.title==='string'&&n.title.length>0&&typeof n.body==='string'&&
      Object.hasOwn(NOTE_CATEGORIES,n.category)&&typeof n.updatedAt==='number'&&Number.isFinite(n.updatedAt);
  }
  function notes(data,query='',category='all'){
    return data.noteCards.filter(n=>validNote(n)&&(category==='all'||n.category===category)&&
      match(query,n.title,n.body,NOTE_CATEGORIES[n.category])).slice().sort((a,b)=>b.updatedAt-a.updatedAt);
  }
  function documents(member,query='',category='all',state='all',status){
    return member.docs.map((d,i)=>({d,i,st:status(d.d)})).filter(({d,st})=>
      (category==='all'||d.category===category)&&(state==='all'||(state==='due'&&st.flag)||(state==='undated'&&!dateValid(d.d)))&&
      match(query,d.t,DOC_CATEGORIES[d.category],d.d)).sort((a,b)=>
      Number(!!b.st.flag)-Number(!!a.st.flag)||(a.st.flag&&b.st.flag?a.d.d.localeCompare(b.d.d):a.i-b.i));
  }
  return {NOTE_CATEGORIES,DOC_CATEGORIES,INCIRA_DEFAULTS,SOCIAL_DEFAULTS,match,migrate,validNote,notes,documents,dateValid};
})();
if(typeof module==='object'&&module.exports)module.exports=HubOrganization;
