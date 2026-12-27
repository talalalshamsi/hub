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
   if(process.env.HUB_SCREENSHOT_DIR)await page.screenshot({path:process.env.HUB_SCREENSHOT_DIR+'/'+colorScheme+'-home.png'});
   await page.locator('[data-cc-project=talal-hub]').click();assert.equal(await page.locator('#cc-detail h3').first().innerText(),'TALAL HUB');
   await page.locator('[data-cc-project=incira]').click();assert.equal(await page.locator('.cc-incira-areas > article').count(),4);
   for(const id of projects.slice(1)){await page.locator('[data-cc-project="'+id+'"]').click();assert.equal(await page.locator('#cc-detail h3').count(),1)}
   await page.setViewportSize({width:320,height:844});await checkOverflow(colorScheme+' selected project at 320');await page.setViewportSize({width:390,height:844});
   await page.locator('#subHome').click();assert.equal(await page.locator('.hub-page-head h1').innerText(),'اشتراكاتي');
   assert.equal(await page.locator('[data-tab=accounts]').getAttribute('aria-current'),'page');
   await page.locator('#subAdd').click();assert.equal(await page.locator('.panel').isVisible(),true);await page.locator('#sNo').click();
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
   await page.locator('[data-tab=home]').click();
   await page.evaluate(()=>navigator.serviceWorker.ready);
   await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
   assert.equal(await page.evaluate(async()=>!!await (await caches.open('hub-v9-8-1')).match('./hub-design.css?v=9.8.1')),true);
   await stopServer(server);await assert.rejects(fetch(base));await page.reload({waitUntil:'domcontentloaded'});await page.locator('#go').waitFor();await pin();await page.locator('.cc-tree').waitFor();
   assert.equal(await page.locator('.cc-root').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(33, 72, 87)');
   assert.deepEqual(errors,[]);log(colorScheme+' offline design cached and no UI errors');
  }finally{await ctx.close();await stopServer(server)}
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
