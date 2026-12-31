/* Optional UI check: requires playwright and Chromium. Run node tests/browser-smoke.cjs. */
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
  const allowed=['index.html','subscriptions.js','subscriptions-ui.js','command-center.js','command-center.css','hub-design.css','github-live.js','github-live.css','hub-owner-links.js','hub-organization.js','sw.js','manifest.json','icon-192.png','icon-512.png'];
  if(!allowed.includes(name)){res.writeHead(404);return res.end();}
  const ext=path.extname(name),mime={'.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png'};
  res.writeHead(200,{'Content-Type':mime[ext]});res.end(fs.readFileSync(path.join(root,name)));
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true,timezoneId:'Asia/Dubai'});
  await context.route('https://api.github.com/**',route=>route.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const log=x=>console.log('PASS '+x);
  const click=sel=>page.locator(sel).click();
  async function pin(){for(const n of '628351')await click('[data-k="'+n+'"]');await click('#go');}
  async function form(name,amount,date,group='personal',currency='AED'){
    await click('#subAdd');await page.locator('#subName').fill(name);await page.locator('#subAmount').fill(amount);await page.locator('#subDate').fill(date);await page.locator('#subGroup').selectOption(group);await page.locator('#subCurrency').selectOption(currency);await click('#sOk');await page.locator('#sheet').waitFor({state:'detached'});
  }
  try{
    await page.goto('http://127.0.0.1:'+server.address().port);
    await pin();await pin();await page.locator('#subHome').waitFor();log('fresh PIN / Hub homepage');
    await click('#subHome');await page.locator('.sub-calendar').waitFor();log('subscription entry and empty calendar');
    let today=await page.evaluate(()=>HubSubscriptions.today());
    await form('Synthetic Alpha','100',today);
    assert.equal(await page.locator('.sub-event-main').count(),1);assert.match(await page.locator('.sub-event-main').innerText(),/Synthetic Alpha/);log('create subscription and monthly event');
    await form('Synthetic Beta','25',today,'incira','USD');
    assert.equal(await page.locator('.sub-event-main').count(),2);assert.match(await page.locator('.sub-stats').innerText(),/USD|US\$|دولار/);log('two currencies separate');
    await click('[data-subgroup="incira"]');assert.equal(await page.locator('.sub-event-main').count(),1);assert.match(await page.locator('.sub-event-main').innerText(),/Synthetic Beta/);log('project filter');
    await click('[data-subgroup="all"]');
    await page.locator('[data-subpay]').first().click();await page.locator('.sub-pay.done').waitFor();log('confirm and persist payment');
    const alpha=()=>page.locator('.sub-event').filter({hasText:'Synthetic Alpha'});
    const oldAmount=await alpha().locator('strong').innerText();
    await alpha().locator('.sub-event-main').click();
    await page.locator('#subAmount').fill('49');await page.locator('#subCurrency').selectOption('USD');await click('#sOk');await page.locator('#sheet').waitFor({state:'detached'});
    assert.equal(await alpha().locator('strong').innerText(),oldAmount);log('edit price and currency preserves confirmed history');
    await click('#subNext');assert.notEqual(await alpha().locator('strong').innerText(),oldAmount);
    const expected=await page.evaluate(()=>HubSubscriptions.money(49,'USD'));
    const norm=x=>x.replace(/\s/g,'').replace(/[\u200e\u200f\u061c]/g,'');
    assert.equal(norm(await alpha().locator('strong').innerText()),norm(expected));log('next month reflects amended price and currency');
    await click('#subPrev');
    await page.locator('.sub-pay.done').click();await page.waitForFunction(()=>!document.querySelector('.sub-pay.done'));
    assert.equal(norm(await alpha().locator('strong').innerText()),norm(expected));log('undo payment uses current forecast');
    await alpha().locator('.sub-event-main').click();await page.locator('#subAmount').fill('100');await page.locator('#subCurrency').selectOption('AED');await click('#sOk');await page.locator('#sheet').waitFor({state:'detached'});
    await click('#subAdd');await page.locator('#subName').fill('Invalid');await page.locator('#subAmount').fill('-1');await click('#sOk');assert.match(await page.locator('#subError').innerText(),/مبلغ/);await click('#sNo');log('reject invalid amount');
    const [download]=await Promise.all([page.waitForEvent('download'),click('#subExport')]);
    const content=fs.readFileSync(await download.path(),'utf8');assert.match(content,/TRIGGER:-P7D/);assert.match(content,/TRIGGER:-P1D/);await click('#sOk');log('calendar export with two reminders');
    if(await page.locator('body').evaluate(e=>e.scrollWidth>innerWidth+1))throw Error('horizontal overflow');
    log('390px layout no horizontal overflow');
    const stored=await page.evaluate(()=>localStorage.getItem('hub.data'));assert.ok(stored);assert.doesNotMatch(stored,/Synthetic Alpha|Synthetic Beta/);log('subscription names not stored as plaintext');
    await page.reload();await pin();await page.locator('#subHome').waitFor();await click('#subHome');assert.equal(await page.locator('.sub-event-main').count(),2);log('reload unlock preserves encrypted records');
    await page.locator('[data-subedit]').first().click();await page.locator('#subStatus').selectOption('stopped');await click('#sOk');await page.locator('#sheet').waitFor({state:'detached'});assert.equal(await page.locator('.sub-event-main').count(),1);log('stopping excludes future charges');
    await page.locator('#subBack').click();await page.locator('#subEntry').waitFor();await click('#subEntry');await page.locator('.sub-calendar').waitFor();log('accounts entry and back navigation');
    await page.setViewportSize({width:1280,height:800});assert.equal(await page.locator('body').evaluate(e=>e.scrollWidth>innerWidth+1),false);log('desktop layout');
    await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await context.setOffline(true);await page.reload();await pin();await page.locator('#subHome').waitFor();await click('#subHome');assert.equal(await page.locator('.sub-event-main').count(),1);log('offline reopen and encrypted data');
    assert.deepEqual(errors,[]);log('no uncaught UI errors');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
