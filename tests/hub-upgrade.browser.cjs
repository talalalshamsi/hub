'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium,webkit}=require('playwright');
const engine=process.env.HUB_BROWSER==='webkit'?webkit:chromium;
const root=path.resolve(__dirname,'..');
const assets=new Set(['index.html','command-center.css','hub-design.css','command-center.js','github-live.css','github-live.js','hub-owner-links.js','hub-organization.js','subscriptions.js','subscriptions-ui.js','manifest.json','sw.js','icon-192.png','icon-512.png']);
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
let newHtml=false,newWorker=false;
const oldCode=fs.readFileSync(path.join(__dirname,'fixtures','command-center-v97.js'));
const oldWorker=fs.readFileSync(path.join(__dirname,'fixtures','sw-v98.js'));
const currentHtml=fs.readFileSync(path.join(root,'index.html'),'utf8');
const oldHtml=currentHtml.replaceAll('?v=10.0.1','').replace("const VERSION = '١٠.٠.١'","const VERSION = '٩.٨'");
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost'),name=url.pathname.slice(1)||'index.html';
 if(!assets.has(name)){res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-Type':mime[path.extname(name)],'Cache-Control':name==='command-center.js'&&!url.search?'max-age=3600':'no-store'});
 const body=name==='index.html'?(newHtml?currentHtml:oldHtml):name==='sw.js'&&!newWorker?oldWorker:name==='command-center.js'&&!newHtml?oldCode:name==='hub-owner-links.js'&&newHtml?"globalThis.HUB_OWNER_LINKS=Object.freeze({almazaji:{url:'https://share.example.test/personal-page'}});":fs.readFileSync(path.join(root,name));
 res.end(body);
});
const stop=()=>new Promise(resolve=>{if(!server.listening)return resolve();server.close(resolve);server.closeAllConnections?.()});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await engine.launch(engine===chromium?{args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined}:{});
 try{
  const ctx=await browser.newContext({colorScheme:'dark',viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await ctx.route('https://api.github.com/**',r=>r.abort());await ctx.route('https://fonts.googleapis.com/**',r=>r.abort());
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const pin=async()=>{for(const n of '123456')await page.locator('[data-k="'+n+'"]').click();await page.locator('#go').click()};
  await page.goto(base);await pin();await pin();await page.locator('#commandCenter').waitFor();
  assert.equal(await page.locator('.cc-tree').count(),0);
  assert.equal(await page.locator('.cc-projects [data-cc-project="talal-hub"]').count(),1);
  await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const stale=await page.evaluate(async()=>{const r=await (await caches.open('hub-v9-8')).match('./command-center.js');return r&&!(await r.text()).includes('function ccTree(')});
  assert.equal(stale,true);
  await page.locator('[data-cc-project=almazaji]').click();assert.equal(await page.locator('#cc-detail a.cc-btn.primary').getAttribute('href'),'https://almazaji.jadeclematis.chatgpt.site/');
  await page.locator('[data-tab=notes]').click();await page.locator('#notes').fill('Synthetic upgrade note');await page.waitForTimeout(600);
  const before=await page.evaluate(()=>localStorage.getItem('hub.data'));assert.ok(before&&!before.includes('Synthetic upgrade note'));
  console.log('PASS reproduced old project card layout and stale script with real previous service worker');
  // Let the old worker keep control during the first new navigation, exactly
  // the transition that showed new colors but the old project grid on iPhone.
  newHtml=true;
  await page.reload({waitUntil:'domcontentloaded'});await pin();await page.locator('.cc-tree .cc-root').waitFor();
  assert.equal(await page.locator('.cc-branches > article').count(),6);
  await page.locator('[data-cc-project=almazaji]').click();assert.equal(await page.locator('#cc-detail a.cc-btn.primary').getAttribute('href'),'https://share.example.test/personal-page');
  assert.equal(await page.evaluate(async()=>!(await caches.keys()).includes('hub-v10-0-1')),true);
  assert.equal(await page.evaluate(async()=>!!await (await caches.open('hub-v9-8')).match('./command-center.js?v=10.0.1')),true);
  await page.locator('[data-tab=notes]').click();assert.equal(await page.locator('#notes').inputValue(),'Synthetic upgrade note');
  console.log('PASS first upgraded navigation bypasses the stale JavaScript while old worker is still active; encrypted note survives');
  await page.locator('[data-tab=home]').click();
  newWorker=true;
  await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()});
  // A cache name can become visible while the new worker is still installing.
  // Wait for the activation/claim and for the exact versioned response, not just names.
  await page.waitForFunction(async()=>{
   const r=await navigator.serviceWorker.getRegistration(),ks=await caches.keys();
   if(r?.active?.state!=='activated'||navigator.serviceWorker.controller?.state!=='activated'||!ks.includes('hub-v10-0-1')||ks.includes('hub-v9-8'))return false;
   const response=await caches.match(new URL('./command-center.js?v=10.0.1',location.href),{cacheName:'hub-v10-0-1'});
   return !!response&&(await response.text()).includes('function ccTree(');
  },null,{timeout:20000});
  await stop();await assert.rejects(fetch(base));await page.reload({waitUntil:'domcontentloaded'});await pin();await page.locator('.cc-tree .cc-root').waitFor();
  await page.locator('[data-tab=notes]').click();assert.equal(await page.locator('#notes').inputValue(),'Synthetic upgrade note');
  await page.locator('[data-tab=home]').click();await page.locator('[data-cc-project=almazaji]').click();assert.equal(await page.locator('#cc-detail a.cc-btn.primary').getAttribute('href'),'https://share.example.test/personal-page');
  assert.deepEqual(errors,[]);
  console.log('PASS fresh worker caches the new release; actual offline reopen shows tree, new owner personal link and preserved encrypted data');
 }finally{await browser.close();await stop()}
})().catch(async e=>{console.error(e);await stop();process.exitCode=1});
