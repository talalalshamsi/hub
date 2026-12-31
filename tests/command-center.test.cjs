const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'..','command-center.js'),'utf8');
function evaluate(expr,ownerLinks){const context=vm.createContext({URL,Date,crypto:globalThis.crypto,HUB_OWNER_LINKS:ownerLinks});vm.runInContext(code,context);return JSON.parse(JSON.stringify(vm.runInContext(expr,context)));}
test('six project cards with four independent INCIRA areas',()=>{const r=evaluate('(()=>{let d={notes:"old"};ccMigrate(d);return {ids:CC_PROJECTS.map(p=>p.id),areas:CC_PROJECTS[0].workspaces,notes:d.notes,stats:ccStats(d.commandCenter.projects["incira-pro"].items)}})()');assert.deepEqual(r.ids,['incira','my-home','talal-hub','uae-calendar','jamiya','almazaji']);assert.deepEqual(r.areas,['incira-pro','incira-store','incira-studio','incira-marketing']);assert.equal(r.notes,'old');assert.equal(r.stats.pct,null);});
test('migration is idempotent; existing records and unrelated fields retained',()=>{const r=evaluate('(()=>{const d={notes:"legacy",sections:{projects:[{t:"HR Management"}]}};ccMigrate(d);d.commandCenter.projects["my-home"].items.push({id:"1",cat:"task",title:"A"});d.commandCenter.projects["my-home"].url="https://example.org";ccMigrate(d);return d})()');assert.equal(r.notes,'legacy');assert.equal(r.sections.projects.length,1);assert.equal(r.commandCenter.projects['my-home'].url,'https://example.org');assert.equal(r.commandCenter.projects['my-home'].items[0].title,'A');assert.equal(r.commandCenter.projects['incira-pro'].items.length,0);});
test('metrics count actual tasks only and approvals separately',()=>{const r=evaluate('ccStats([{cat:"task",status:"done"},{cat:"task",status:"active"},{cat:"next",status:"review"},{cat:"decision",status:"pending"},{cat:"issue",status:"blocked"},{cat:"test",status:"done"}])');assert.equal(r.tasks,3);assert.equal(r.done,1);assert.equal(r.pct,33);assert.equal(r.issues,1);assert.equal(r.decisions,1);assert.equal(r.review,1);});
test('only safe HTTP(S) links and no credential-bearing URLs',()=>{const r=evaluate('["javascript:alert(1)","data:text/html,x","https://user:pass@example.org","https://example.org/","http://example.org/"].map(ccWebUrl)');assert.deepEqual(r,['','','','https://example.org/','http://example.org/']);});
test('excluded shortcuts hidden without changing unrelated links',()=>{const r=evaluate('["HR Management","إجازات الموظفين","Family Tree","شجرة العائلة","INCIRA PRO","MY HOME 360","تقويم الإمارات"].map(t=>ccIsExcluded({t}))');assert.deepEqual(r,[true,true,true,true,false,false,false]);});

test('INCIRA aggregates operations and storefront once without mixing home data',()=>{const r=evaluate('(()=>{const d={};ccMigrate(d);d.commandCenter.projects["incira-pro"].items.push({id:"a",cat:"task",status:"done"});d.commandCenter.projects["incira-store"].items.push({id:"b",cat:"task",status:"pending"},{id:"c",cat:"decision",status:"pending"});d.commandCenter.projects["my-home"].items.push({id:"d",cat:"task",status:"pending"});const combined=ccGroupItems(CC_PROJECTS[0],d);return {stats:ccStats(combined),ids:combined.map(i=>i.id),sources:combined.map(i=>i.project),stored:d.commandCenter.projects["incira-pro"].items,all:CC_PROJECTS.flatMap(g=>ccGroupItems(g,d)).length}})()');assert.equal(r.stats.tasks,2);assert.equal(r.stats.pct,50);assert.equal(r.stats.decisions,1);assert.deepEqual(r.ids,['a','b','c']);assert.deepEqual(r.sources,['incira-pro','incira-store','incira-store']);assert.equal(r.stored[0].project,undefined);assert.equal(r.all,4);});
test('upgrade preserves both workspace settings, histories and identical record IDs independently',()=>{const r=evaluate('(()=>{const d={commandCenter:{projects:{"incira-pro":{url:"https://ops.example/",repo:"",version:"A",items:[{id:"same",title:"ops"}],history:[{text:"ops"}]},"incira-store":{url:"https://store.example/",repo:"",version:"B",items:[{id:"same",title:"store"}],history:[{text:"store"}]}}}};ccMigrate(d);ccMigrate(d);return {p:d.commandCenter.projects["incira-pro"],s:d.commandCenter.projects["incira-store"],items:ccGroupItems(CC_PROJECTS[0],d)}})()');assert.equal(r.p.url,'https://ops.example/');assert.equal(r.s.url,'https://store.example/');assert.equal(r.p.version,'A');assert.equal(r.s.version,'B');assert.equal(r.p.history[0].text,'ops');assert.equal(r.s.history[0].text,'store');assert.deepEqual(r.items.map(x=>x.project),['incira-pro','incira-store']);});
test('Gemini joins the team and the legacy sara key keeps the same Muse identity',()=>{const r=evaluate('CC_PEOPLE');assert.equal(r.claude,'Claude Code');assert.equal(r.sara,'سلطان (Muse)');assert.equal(r.gemini,'Gemini');assert.equal(r.chatgpt,'ChatGPT');});
test('unified overview renders both links, both work areas, and no home content',()=>{const r=evaluate('(()=>{globalThis.esc=s=>String(s??"");globalThis.DATA={};ccMigrate(DATA);ccView.project="incira";DATA.commandCenter.projects["incira-pro"].items.push({id:"a",title:"operations",cat:"task",status:"done"});DATA.commandCenter.projects["incira-store"].items.push({id:"b",title:"storefront",cat:"task",status:"pending"});return ccInciraOverview()})()');assert.ok(r.includes('operations'));assert.ok(r.includes('storefront'));assert.ok(r.includes('https://incira.ae/'));assert.ok(r.includes('https://talalalshamsi.github.io/print3d-calc/'));assert.ok(r.includes('data-cc-workspace="incira-store"'));assert.ok(!r.includes('MY HOME 360'));});

test('new workspaces and custom projects preserve prior data without sharing records',()=>{const r=evaluate('(()=>{let d={commandCenter:{custom:[{id:"custom-12345678-1234-1234-1234-123456789abc",name:"My project",description:"Test area"},{id:"__proto__",name:"bad"},{id:"custom-aaaaaaaaaaaaaaaa",name:"Family Tree"}],projects:{"incira-pro":{items:[{id:"old",title:"old record"}],history:[]}}}};ccMigrate(d);ccMigrate(d);return {groups:ccProjects(d).map(x=>x.id),data:d.commandCenter.projects}})()');assert.equal(r.groups.length,7);assert.equal(r.data['incira-pro'].items[0].title,'old record');for(const k of ['incira-marketing','incira-studio','my-home','uae-calendar','jamiya','almazaji','custom-12345678-1234-1234-1234-123456789abc'])assert.equal(r.data[k].items.length,0);assert.equal(Object.hasOwn(r.data,'__proto__'),false);});
test('custom definition IDs are deduplicated, excluded projects ignored, legacy definitions retained',()=>{const r=evaluate('(()=>{const d={commandCenter:{custom:[{id:"custom-1234567890abcdef",name:"One"},{id:"custom-1234567890abcdef",name:"Duplicate"},{id:"custom-aaaaaaaaaaaaaaaa",name:"HR Management"}]}};ccMigrate(d);return {groups:ccProjects(d),custom:d.commandCenter.custom}})()');assert.equal(r.groups.length,7);assert.equal(r.groups.at(-1).name,'One');assert.equal(r.custom.length,3);});

test('retired Masarif and Qahwati shortcuts are filtered, not other services or saved records',()=>{
  const r=evaluate('(()=>{const d={sections:{projects:[{t:"مصاريف",u:"https://example.test/expense"},{t:"قهوتي",u:""},{t:"جمعيتي"},{t:"تقويم الإمارات"},{t:"مكتبي الشخصي"},{t:"مصاريف المشروع"}]}};ccMigrate(d);return {visible:d.sections.projects.filter(x=>!ccIsExcluded(x)).map(x=>x.t),stored:d.sections.projects.length,aliases:["المصاريف","تطبيق المصاريف","قهوتي"].map(t=>ccIsExcluded({t})),custom:ccIsExcluded({t:"الاشتراكات"})}})()');
  assert.deepEqual(r.visible,['جمعيتي','تقويم الإمارات','مكتبي الشخصي','مصاريف المشروع']);assert.equal(r.stored,6);assert.deepEqual(r.aliases,[true,true,true]);assert.equal(r.custom,false);
});
test('fresh setup and old vault UI both exclude retired app links',()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const defaults=html.slice(html.indexOf('const DEFAULT ='),html.indexOf('const SECTION_NAMES'));
  assert.doesNotMatch(defaults,/t:'(?:مصاريف|قهوتي)'/);
  assert.match(html,/S\.projects\.map\(\(it,i\)=>ccIsExcluded\(it\)\?'':rowItem/);
  assert.match(html,/k==='projects'&&ccIsExcluded\(it\)/);
  assert.match(html,/quick\('rOffice','wallet','مكتبي الشخصي'/);
});

test('public build never embeds owner-only personal or Home links',()=>{
  const r=evaluate('(()=>{const d={};ccMigrate(d);return {home:d.commandCenter.projects["my-home"],personal:d.commandCenter.projects.almazaji,store:CC_RELATED_LINKS["incira-store"]}})()');
  assert.equal(r.home.url,'');assert.equal(r.home.repo,'');assert.equal(r.personal.url,'');assert.equal(r.store[0].url,'https://shop.incira.ae/');
  const placeholder=fs.readFileSync(path.join(__dirname,'..','hub-owner-links.js'),'utf8');assert.match(placeholder,/Object.freeze\(\{\}\)/);assert.doesNotMatch(code,/workers\.dev|github\.com\/talalalshamsi\/my-home-360/);
});
test('owner-only defaults fill blank old vault fields once, preserve custom links and intentional clears',()=>{
  const links={'my-home':{url:'https://staging.example.test',repo:'https://repo.example.test'},almazaji:{url:'https://share.example.test/personal-page'}};
  const r=evaluate('(()=>{const d={commandCenter:{projects:{"my-home":{url:"",repo:"https://custom.example.test/",items:[{id:"preserve"}]},almazaji:{url:""}}}};ccMigrate(d);const p=d.commandCenter.projects["my-home"],first=p.url,repo=p.repo,name=d.commandCenter.projects.almazaji.url,label=ccLinkLabel(CC_WORKSPACES.find(x=>x.id==="my-home"),p.url);p.url="";d.commandCenter.projects.almazaji.url="";ccMigrate(d);return {first,repo,name,label,cleared:p.url,personalCleared:d.commandCenter.projects.almazaji.url,item:p.items[0]}})()',links);
  assert.equal(r.first,'https://staging.example.test/');assert.equal(r.repo,'https://custom.example.test/');assert.equal(r.name,'https://share.example.test/personal-page');assert.match(r.label,/Staging/);assert.equal(r.cleared,'');assert.equal(r.personalCleared,'');assert.equal(r.item.id,'preserve');
});
test('owner-only links refuse unsafe URLs and credential-bearing URLs',()=>{
  const r=evaluate('(()=>{const d={};ccMigrate(d);return d.commandCenter.projects["my-home"]})()',{'my-home':{url:'javascript:alert(1)',repo:'https://user:password@example.test/'}});
  assert.equal(r.url,'');assert.equal(r.repo,'');
});
test('store and internal spaces present independently labelled safe links',()=>{
  const r=evaluate('(()=>{globalThis.esc=s=>String(s??"");globalThis.DATA={};ccMigrate(DATA);return ccInciraOverview()})()');
  assert.match(r,/فتح الموقع الرسمي/);assert.match(r,/متجر Shopify/);assert.match(r,/https:\/\/shop\.incira\.ae\//);assert.match(r,/مساحة مستقلة داخل الهب/);assert.match(r,/noopener noreferrer/);
});

test('verified tree renders one Hub root, five project branches and one subscription branch without mutating vault',()=>{
  const r=evaluate(`(()=>{globalThis.esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;");globalThis.svg=()=>'<svg></svg>';globalThis.DATA={};ccMigrate(DATA);const before=JSON.stringify(DATA),html=ccTree(ccProjects());return {html,unchanged:before===JSON.stringify(DATA)}})()`);
  assert.equal(r.unchanged,true);
  assert.equal((r.html.match(/data-cc-project="talal-hub"/g)||[]).length,1);
  assert.equal((r.html.match(/id="subHome"/g)||[]).length,1);
  const [root,branches]=r.html.split('cc-projects cc-branches');
  assert.match(root,/cc-root.*TALAL HUB/);
  assert.doesNotMatch(branches,/data-cc-project="talal-hub"/);
  assert.deepEqual([...branches.matchAll(/data-cc-project="([^"]+)"/g)].map(x=>x[1]),['incira','my-home','uae-calendar','jamiya','almazaji']);
  assert.doesNotMatch(r.html,/<progress/);
});
test('tree retains custom groups, escapes names, and displays valid computed progress',()=>{
  const r=evaluate(`(()=>{globalThis.esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;");globalThis.svg=()=>'<svg></svg>';globalThis.DATA={commandCenter:{custom:[{id:"custom-1234567890abcdef",name:"<b>Custom</b>"}]}};ccMigrate(DATA);DATA.commandCenter.projects["my-home"].items.push({id:"a",cat:"task",status:"done"});return ccTree(ccProjects())})()`);
  assert.match(r,/data-cc-project="custom-1234567890abcdef"/);
  assert.match(r,/&lt;b>Custom&lt;\/b>/);
  assert.match(r,/data-cc-group="my-home" value="100"/);
  assert.doesNotMatch(r,/<b>Custom<\/b>/);
});

test('replace the legacy personal page only once, preserving records and unrelated data',()=>{
  const owner={almazaji:{url:'https://share.example.test/personal-page'}};
  const r=evaluate(`(()=>{const d={notes:'kept',commandCenter:{linkSeedsV1:{'almazaji:url':true},projects:{almazaji:{url:'https://almazaji.jadeclematis.chatgpt.site/',repo:'https://example.test/repo',items:[{id:'keep'}],history:[{text:'kept'}]},'my-home':{url:'https://home.example.test/'}}}};ccMigrate(d);const p=d.commandCenter.projects.almazaji,first=p.url,items=p.items,history=p.history,repo=p.repo; p.url='https://custom.example.test/';ccMigrate(d);const custom=p.url;p.url='';ccMigrate(d);return {first,items,history,repo,custom,cleared:p.url,home:d.commandCenter.projects['my-home'].url,notes:d.notes}})()`,owner);
  assert.equal(r.first,'https://share.example.test/personal-page');assert.deepEqual(r.items,[{id:'keep'}]);assert.deepEqual(r.history,[{text:'kept'}]);assert.equal(r.repo,'https://example.test/repo');assert.equal(r.custom,'https://custom.example.test/');assert.equal(r.cleared,'');assert.equal(r.home,'https://home.example.test/');assert.equal(r.notes,'kept');
});
test('personal migration preserves custom/cleared pre-existing links and legacy link in public fallback',()=>{
  const scenario=`(()=>{const d={commandCenter:{linkSeedsV1:{'almazaji:url':true},projects:{almazaji:{url:VALUE}}}};ccMigrate(d);return d.commandCenter.projects.almazaji.url})()`;
  const owner={almazaji:{url:'https://share.example.test/personal-page'}};
  for(const url of ['https://custom.example.test/',''])assert.equal(evaluate(scenario.replace('VALUE',JSON.stringify(url)),owner),url);
  assert.equal(evaluate(scenario.replace('VALUE',JSON.stringify('https://almazaji.jadeclematis.chatgpt.site/'))),'https://almazaji.jadeclematis.chatgpt.site/');
  assert.equal(evaluate(scenario.replace('VALUE',JSON.stringify('https://almazaji.jadeclematis.chatgpt.site/')),{almazaji:{url:'javascript:alert(1)'}}),'https://almazaji.jadeclematis.chatgpt.site/');
});
