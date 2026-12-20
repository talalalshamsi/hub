const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,acceptDownloads:true});
const requests=[];
const a='a'.repeat(40),b='b'.repeat(40);
await ctx.route('https://api.github.com/**',async route=>{
  const url=new URL(route.request().url());requests.push(url);
  let data;
  if(url.pathname.endsWith('/commits'))data=[{sha:a,commit:{message:'Synthetic commit',committer:{date:'2026-12-20T10:00:00Z'}}}];
  else if(url.pathname.endsWith('/pulls'))data=[{number:38,state:'open',draft:true,title:'Synthetic review',head:{sha:b}}];
  else if(url.pathname==='/search/issues')data={total_count:2,incomplete_results:false,items:[{number:1,state:'open',title:'Synthetic issue'}]};
  else if(url.pathname.endsWith('/actions/runs'))data={workflow_runs:[{id:123,workflow_id:2,head_sha:url.searchParams.get('head_sha'),status:'completed',conclusion:'success',name:'Synthetic CI'}]};
  else return route.abort();
  await route.fulfill({status:200,headers:{'content-type':'application/json','access-control-allow-origin':'*'},body:JSON.stringify(data)});
});
const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
const base=process.env.HUB_TEST_URL||'http://127.0.0.1:8765';
let passes=0;const pass=x=>{passes++;console.log('PASS',x);};
async function pin(){for(const k of '123456')await page.locator('[data-k="'+k+'"]').click();await page.locator('#go').click();}
async function select(id){if(id.startsWith('incira-')){await page.locator('[data-cc-project="incira"]').click();await page.locator('.cc-incira-nav [data-cc-workspace="'+id+'"]').click();}else{await page.locator('[data-cc-project="'+id+'"]').click();}}
async function add({title,cat='task',status='pending',details='',person='sara',evidence=''}){await page.locator('[data-cc-action="add"]').click();const f=page.locator('#cc-item-form');await f.locator('[name=title]').fill(title);await f.locator('[name=cat]').selectOption(cat);await f.locator('[name=status]').selectOption(status);await f.locator('[name=person]').selectOption(person);await f.locator('[name=details]').fill(details);await f.locator('[name=evidence]').fill(evidence);await f.locator('button[type=submit]').click();}
await page.goto(base);
await pin();await pin();await page.locator('#commandCenter').waitFor();assert.equal(await page.locator('.cc-project').count(),3);assert.equal(await page.locator('.cc-progress').count(),0);assert.equal(await page.getByText('إجازات الموظفين',{exact:true}).count(),0);pass('three approved projects shown, no invented progress or HR shortcut');
await page.locator('#cc-github-live .gh-live-card .gh-pr-block').nth(2).waitFor();
assert.equal(await page.locator('#cc-github-live .gh-live-card').count(),3);
assert.equal(await page.locator('#cc-github-live .gh-result.success').count(),6);
assert.equal(await page.locator('#cc-github-live .gh-pr-block').getByText('Synthetic review',{exact:false}).count(),3);
assert.equal(requests.length,15);
for(const u of requests){assert.equal(u.hostname,'api.github.com');assert.ok(u.pathname==='/search/issues'?/^repo:talalalshamsi\/(print3d-calc|incira|hub) is:issue is:open$/.test(u.searchParams.get('q')):/^\/repos\/talalalshamsi\/(print3d-calc|incira|hub)\//.test(u.pathname));}
assert.equal(await page.locator('#gh-refresh').isDisabled(),true);
pass('public GitHub snapshot and exact-HEAD CI; private data remains manual');
await select('incira-pro');await add({title:'Synthetic task',details:'<img src=x onerror=alert(1)>'});await page.getByText('تم حفظ السجل.',{exact:true}).waitFor();assert.equal(await page.locator('.cc-item img').count(),0);assert.equal(await page.locator('.cc-item').count(),1);pass('create task and safe text escaping');
await select('incira-store');assert.equal(await page.locator('.cc-item').count(),0);await add({title:'Synthetic storefront note',cat:'note'});await page.getByText('تم حفظ السجل.',{exact:true}).waitFor();await page.locator('.cc-incira-nav [data-cc-workspace="incira"]').click();assert.equal(await page.locator('#cc-detail').getByText('Synthetic task',{exact:true}).count(),1);assert.equal(await page.locator('#cc-detail').getByText('Synthetic storefront note',{exact:true}).count(),1);assert.equal(await page.locator('[data-cc-project="incira-store"]').count(),0);pass('unified INCIRA overview displays both independent work areas');
await select('my-home');assert.equal(await page.locator('.cc-item').count(),0);await add({title:'Synthetic issue',cat:'issue',status:'blocked'});await page.getByText('تم حفظ السجل.',{exact:true}).waitFor();assert.equal(await page.locator('.cc-item').count(),1);await select('incira-pro');assert.equal(await page.locator('.cc-item').getByText('Synthetic issue',{exact:true}).count(),0);pass('project records isolated');
await page.locator('[data-cc-edit]').click();await page.locator('#cc-item-form [name=status]').selectOption('done');await page.locator('#cc-item-form button[type=submit]').click();await page.getByText('أضف دليلاً أو نتيجة أو مرجع القرار قبل تسجيل الاكتمال.').waitFor();await page.locator('#cc-item-form [name=evidence]').fill('synthetic test passed');await page.locator('#cc-item-form button[type=submit]').click();await page.getByText('تم حفظ السجل.',{exact:true}).waitFor();assert.equal(await page.locator('.cc-progress').getAttribute('value'),'100');pass('completion requires evidence; computed progress updated');
await page.locator('#cc-search').fill('nonexistent');assert.equal(await page.locator('.cc-item').count(),0);await page.locator('#cc-search').fill('Synthetic');assert.equal(await page.locator('.cc-item').count(),1);await page.locator('#cc-status').selectOption('pending');assert.equal(await page.locator('.cc-item').count(),0);await page.locator('#cc-status').selectOption('all');pass('search and status filters');
await page.locator('[data-cc-action="meta"]').click();await page.locator('#cc-meta-form [name=version]').fill('TEST-1');await page.locator('#cc-meta-form [name=release]').fill('staging');await page.locator('#cc-meta-form button[type=submit]').click();await page.getByText('تم حفظ الإعدادات.').waitFor();await page.locator('.cc-incira-nav [data-cc-workspace="incira"]').click();assert.ok((await page.locator('#cc-detail').innerText()).includes('TEST-1'));pass('edit project metadata');
const raw=await page.evaluate(()=>localStorage.getItem('hub.data'));assert.ok(raw.includes('"ct"')&&!raw.includes('Synthetic task')&&!raw.includes('TEST-1'));pass('project data encrypted at rest');
await page.reload();await page.locator('#go').waitFor();assert.equal(await page.locator('#commandCenter').count(),0);await pin();await page.locator('#commandCenter').waitFor();await select('incira-pro');assert.equal(await page.locator('.cc-item').getByText('Synthetic task',{exact:true}).count(),1);assert.equal(await page.locator('.cc-progress').getAttribute('value'),'100');pass('lock and re-open retains records and metadata');
await page.locator('[data-tab=notes]').click();await page.locator('textarea').fill('legacy note preserved');await page.waitForTimeout(500);await page.locator('[data-tab=home]').click();await page.locator('#commandCenter').waitFor();await page.locator('[data-tab=notes]').click();assert.equal(await page.locator('textarea').inputValue(),'legacy note preserved');await page.locator('[data-tab=home]').click();pass('existing notes and navigation still work');
for(const width of [320,390,1280]){await page.setViewportSize({width,height:844});await page.locator('#commandCenter').waitFor();const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false,'overflow at '+width);}pass('responsive 320/390/1280 px');
await select('incira-pro');page.once('dialog',d=>d.accept());await page.locator('[data-cc-delete]').click();await page.getByText('تم حذف السجل.').waitFor();assert.equal(await page.locator('.cc-item').count(),0);pass('delete only selected record');
await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await ctx.setOffline(true);await page.reload();await page.locator('#go').waitFor();await pin();await page.locator('#commandCenter').waitFor();await select('my-home');assert.equal(await page.locator('.cc-item').getByText('Synthetic issue',{exact:true}).count(),1);pass('offline unlock and project records with cached assets');await ctx.setOffline(false);
assert.deepEqual(errors,[]);pass('no uncaught browser errors');
await page.screenshot({path:'/tmp/talal-pro-command-center.png',fullPage:false});
await browser.close();console.log('Browser checks: '+passes+'/'+passes);
})().catch(e=>{console.error(e);process.exit(1)});
