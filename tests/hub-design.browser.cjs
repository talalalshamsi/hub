'use strict';
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const engine=process.env.HUB_BROWSER==='webkit'?webkit:chromium;
const root=path.resolve(__dirname,'..');
const assets=new Set(['index.html','command-center.css','hub-design.css','command-center.js','github-live.css','github-live.js','hub-owner-links.js','hub-organization.js','subscriptions.js','subscriptions-ui.js','manifest.json','sw.js','icon-192.png','icon-512.png']);
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
function makeServer(){
 return http.createServer((req,res)=>{const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';if(!assets.has(name)){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':mime[path.extname(name)]});res.end(fs.readFileSync(path.join(root,name)))});
}
function stopServer(server){return new Promise(resolve=>{if(!server.listening)return resolve();server.close(resolve);server.closeAllConnections?.()})}
const labels={home:'المشاريع',docs:'الأوراق',accounts:'الحسابات',notes:'الملاحظات',settings:'الإعدادات'};
const projects=['incira','my-home','uae-calendar','jamiya','almazaji'];
const log=x=>console.log('PASS '+x);
(async()=>{
 const browser=await engine.launch(engine===chromium?{args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined}:{});
 try {
 for(const colorScheme of ['dark','light']){
  const server=makeServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const ctx=await browser.newContext({colorScheme,viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'});
  try {
   await ctx.route('https://api.github.com/**',r=>r.abort());
   await ctx.route('https://fonts.googleapis.com/**',r=>r.abort());
   const page=await ctx.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base);const pin=async()=>{for(const n of '123456')await page.locator('[data-k="'+n+'"]').click();await page.locator('#go').click()};
   const checkOverflow=async(label)=>{
    const measure=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('body *')].map(e=>({tag:e.tagName,cls:typeof e.className==='string'?e.className:'',id:e.id,left:Math.round(e.getBoundingClientRect().left),right:Math.round(e.getBoundingClientRect().right),width:Math.round(e.getBoundingClientRect().width)})).filter(e=>e.width>0&&(e.left< -1||e.right>innerWidth+1)).slice(0,20)}));
    assert.ok(measure.scroll<=measure.width+1,label+' '+JSON.stringify(measure));
   };
   await checkOverflow('lock');await pin();await pin();await page.locator('#commandCenter').waitFor();
   assert.equal(await page.locator('.cc-tree .cc-root [data-cc-project=talal-hub]').count(),1);
   assert.equal(await page.locator('.cc-branches > article').count(),6);
   assert.deepEqual(await page.locator('.cc-branches [data-cc-project]').evaluateAll(es=>es.map(e=>e.dataset.ccProject)),projects);
   assert.equal(await page.locator('.cc-branches #subHome').count(),1);
   log(colorScheme+' root with six actionable branches');
   const ops=page.locator('#cc-operations');
   assert.ok(await ops.isVisible());assert.equal(await ops.locator('[data-cc-ops-queue=all] strong').innerText(),'0');
   async function createRecord(project,{title,cat,status,person,due=''}){
    await page.locator('[data-cc-project="'+project+'"]').click();
    await page.locator('[data-cc-action=add]').click();
    const form=page.locator('#cc-item-form');
    await form.locator('[name=title]').fill(title);await form.locator('[name=cat]').selectOption(cat);await form.locator('[name=status]').selectOption(status);await form.locator('[name=person]').selectOption(person);
    if(due)await form.locator('[name=due]').fill(due);
    await form.locator('button[type=submit]').click();await page.getByText('تم حفظ السجل.',{exact:true}).waitFor();
   }
   await createRecord('my-home',{title:'Synthetic construction task',cat:'task',status:'active',person:'claude'});
   await createRecord('jamiya',{title:'Synthetic monitoring issue',cat:'issue',status:'blocked',person:'sara',due:'2025-01-01'});
   await createRecord('uae-calendar',{title:'Synthetic review test',cat:'test',status:'review',person:'sara'});
   await createRecord('talal-hub',{title:'Synthetic approval decision',cat:'decision',status:'pending',person:'talal'});
   await page.locator('[data-cc-action=close]').click();
   assert.equal(await ops.locator('[data-cc-ops-queue=all] strong').innerText(),'4');
   for(const q of ['operations','monitoring','development','decisions'])assert.equal(await ops.locator('[data-cc-ops-queue='+q+'] strong').innerText(),'1');
   assert.match(await ops.innerText(),/1 متأخرة/);
   await ops.locator('[data-cc-ops-queue=monitoring]').click();await ops.locator('#cc-ops-group').selectOption('jamiya');await ops.locator('#cc-ops-person').selectOption('sara');await ops.locator('#cc-ops-status').selectOption('blocked');
   assert.equal(await ops.locator('.cc-ops-row').count(),1);
   assert.match(await ops.locator('.cc-ops-row').innerText(),/Synthetic monitoring issue/);
   await ops.locator('.cc-ops-row').click();
   assert.equal(await page.locator('#cc-item-form [name=title]').inputValue(),'Synthetic monitoring issue');
   await page.locator('#cc-item-form [name=status]').selectOption('done');await page.locator('#cc-item-form [name=evidence]').fill('Synthetic pass evidence');await page.locator('#cc-item-form button[type=submit]').click();await page.getByText('تم حفظ السجل.',{exact:true}).waitFor();
   assert.equal(await ops.locator('[data-cc-ops-queue=monitoring] strong').innerText(),'0');assert.equal(await ops.locator('[data-cc-ops-queue=all] strong').innerText(),'3');
   await ops.locator('#cc-ops-tech').click();assert.equal(await page.locator('#cc-technical').evaluate(e=>e.open),true);
   log(colorScheme+' operations queues, filters, exact record edit, evidence and technical panel');

   if(process.env.HUB_SCREENSHOT_DIR)await page.screenshot({path:process.env.HUB_SCREENSHOT_DIR+'/'+colorScheme+'-home.png'});
   await page.locator('[data-cc-project=talal-hub]').click();assert.equal(await page.locator('#cc-detail h3').first().innerText(),'TALAL HUB');
   await page.locator('[data-cc-project=incira]').click();assert.equal(await page.locator('.cc-incira-areas > article').count(),4);
   for(const id of projects.slice(1)){await page.locator('[data-cc-project="'+id+'"]').click();assert.equal(await page.locator('#cc-detail h3').count(),1)}
   await page.setViewportSize({width:320,height:844});await checkOverflow(colorScheme+' selected project at 320');await page.setViewportSize({width:390,height:844});
   await page.locator('#subHome').click();assert.equal(await page.locator('.hub-page-head h1').innerText(),'اشتراكاتي');
   assert.equal(await page.locator('[data-tab=accounts]').getAttribute('aria-current'),'page');
   await page.locator('#subAdd').click();assert.equal(await page.getByRole('dialog',{name:'اشتراك جديد'}).isVisible(),true);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'sNo');
   assert.equal(await page.evaluate(()=>document.getElementById('app').inert&&document.getElementById('tabs').inert),true);
   await page.keyboard.press('Shift+Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'subUrl');
   await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'sNo');
   await page.keyboard.press('Escape');await page.locator('#sheet').waitFor({state:'detached'});
   assert.equal(await page.evaluate(()=>document.activeElement.id),'subAdd');
   assert.equal(await page.evaluate(()=>document.getElementById('app').inert||document.getElementById('tabs').inert),false);
   log(colorScheme+' named modal traps keyboard focus, dismisses and restores opener');
   async function hitTarget(locator){
     const box=await locator.boundingBox();assert.ok(box&&box.width>=43.5&&box.height>=43.5,JSON.stringify(box));
   }
   const dayTargets=page.locator('.sub-day');
   await hitTarget(dayTargets.first());
   await page.setViewportSize({width:320,height:844});
   assert.ok(await page.locator('#subDayPicker').isVisible());assert.equal(await page.locator('.sub-grid').isVisible(),false);
   await hitTarget(page.locator('#subDayPicker'));
   const day=await page.locator('#subDayPicker option').nth(1).getAttribute('value');
   await page.locator('#subDayPicker').selectOption(day);
   assert.equal(await page.locator('#subDayPicker').inputValue(),day);
   await page.locator('#subAll').click();assert.equal(await page.locator('#subDayPicker').inputValue(),'');
   await checkOverflow(colorScheme+' compact calendar 320');
   await page.setViewportSize({width:390,height:844});assert.equal(await page.locator('#subDayPicker').isVisible(),false);
   log(colorScheme+' compact calendar preserves day selection and 44px targets');
   await page.locator('[data-tab=docs]').click();await page.locator('#addDoc').click();
   assert.ok(await page.getByRole('dialog',{name:/ورقة جديدة/}).isVisible());
   assert.ok(await page.getByRole('textbox',{name:'رابط الورقة (اختياري)'}).isVisible());
   const chooser=page.waitForEvent('filechooser');
   await page.locator('#addP').click();await (await chooser).setFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 synthetic')});
   const remove=page.getByRole('button',{name:'حذف المرفق'});await remove.waitFor();await hitTarget(remove);await remove.click();
   assert.equal(await remove.count(),0);await page.locator('#sNo').click();
   await page.locator('[data-tab=settings]').click();await hitTarget(page.locator('#bioT'));
   await page.locator('#bulk').click();assert.ok(await page.getByRole('textbox',{name:'الروابط بالجملة'}).isVisible());await page.keyboard.press('Escape');
   log(colorScheme+' attachment and Face ID targets and named fields');
   log(colorScheme+' all branch navigation, nested INCIRA and subscription form');
   for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:844});
    const signatures=[];
    for(const [tab,label] of Object.entries(labels)){
     await page.locator('[data-tab="'+tab+'"]').click();
     assert.equal(await page.locator('.hub-page-head h1').innerText(),label);
     assert.equal(await page.locator('[data-tab="'+tab+'"]').getAttribute('aria-current'),'page');
     signatures.push(await page.locator('.hub-page-head h1').evaluate(e=>[getComputedStyle(e).fontSize,getComputedStyle(e).fontWeight,getComputedStyle(e).color].join('|')));
     await checkOverflow(tab+' '+width);
     if(width===390&&process.env.HUB_SCREENSHOT_DIR)await page.screenshot({path:process.env.HUB_SCREENSHOT_DIR+'/'+colorScheme+'-'+tab+'.png'});
    }
    await page.locator('[data-tab=accounts]').click();await page.locator('#subEntry').click();
    signatures.push(await page.locator('.hub-page-head h1').evaluate(e=>[getComputedStyle(e).fontSize,getComputedStyle(e).fontWeight,getComputedStyle(e).color].join('|')));
    assert.equal(new Set(signatures).size,1);
    await checkOverflow('subscriptions '+width);
    if(width===390&&process.env.HUB_SCREENSHOT_DIR)await page.screenshot({path:process.env.HUB_SCREENSHOT_DIR+'/'+colorScheme+'-subscriptions.png'});
    log(colorScheme+' six consistent page titles and no overflow at '+width+'px');
   }
   // Browser font preference simulation (not a physical device Dynamic Type test).
   await page.setViewportSize({width:390,height:844});
   await page.evaluate(()=>document.documentElement.style.fontSize='200%');
   for(const tab of Object.keys(labels)){
     await page.locator('[data-tab="'+tab+'"]').click();
     assert.ok(await page.locator('.hub-page-head h1').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=50));
     await checkOverflow(colorScheme+' 200% font '+tab);
   }
   await page.locator('[data-tab=accounts]').click();await page.locator('#subEntry').click();await checkOverflow(colorScheme+' 200% subscriptions');
   await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
   log(colorScheme+' 200% text setting scales headings and keeps pages within the viewport');
   await page.locator('[data-tab=home]').click();
   await page.evaluate(()=>navigator.serviceWorker.ready);
   await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
   assert.equal(await page.evaluate(async()=>!!await (await caches.open('hub-v10-0-1')).match('./hub-design.css?v=10.0.1')),true);
   await stopServer(server);await assert.rejects(fetch(base));await page.reload({waitUntil:'domcontentloaded'});await page.locator('#go').waitFor();await pin();await page.locator('.cc-tree').waitFor();
   assert.equal(await page.locator('.cc-root').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(33, 72, 87)');
   assert.deepEqual(errors,[]);log(colorScheme+' offline design cached and no UI errors');
  }finally{await ctx.close();await stopServer(server)}
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
