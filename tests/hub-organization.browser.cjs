const assert=require('node:assert/strict'),fs=require('node:fs'),{chromium,webkit}=require('playwright');
const wk=process.env.HUB_BROWSER==='webkit';
(async()=>{
const browser=await(wk?webkit:chromium).launch(wk?{headless:true}:{executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
try{
const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true}),page=await ctx.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));await ctx.route('https://api.github.com/**',r=>r.abort());await ctx.route('https://fonts.googleapis.com/**',r=>r.abort());
const base=process.env.HUB_TEST_URL||'http://127.0.0.1:8765';let passes=0;
const pass=t=>{console.log('PASS '+t);passes++};
const pin=async()=>{for(const n of '123456')await page.locator('[data-k="'+n+'"]').click();await page.locator('#go').click()};
const tab=async k=>{await page.locator('[data-tab="'+k+'"]').click()};
const addNote=async(title,body,category)=>{await page.locator('#newNote').click();await page.locator('#noteTitle').fill(title);await page.locator('#noteBody').fill(body);await page.locator('#noteType').selectOption(category);await page.locator('#sOk').click();await page.locator('#sheet').waitFor({state:'detached'})};
await page.goto(base);await pin();await pin();await page.locator('#commandCenter').waitFor();
await tab('accounts');assert.equal(await page.getByText('incira.ae',{exact:true}).count(),1);assert.equal(await page.getByText('@incira.ae',{exact:true}).count(),1);assert.equal(await page.getByText('@tarafdesign9',{exact:true}).count(),0);assert.equal(await page.getByText('@almazaji',{exact:true}).count(),3);pass('current public account defaults; outdated business links retired');
await page.locator('#accountQuery').fill('incira.ae');assert.equal(await page.locator('#accountGroups .row').count(),2);await page.locator('#accountQuery').fill('');pass('search account list');
await tab('notes');await page.locator('#notes').fill('Synthetic legacy quick');await page.waitForTimeout(500);
const savedQuick=await page.evaluate(()=>localStorage.getItem('hub.data'));await page.locator('#noteQuery').focus();await page.waitForTimeout(450);assert.equal(await page.evaluate(()=>localStorage.getItem('hub.data')),savedQuick);pass('leaving an already-saved quick note does not re-encrypt or mutate vault');
await addNote('Synthetic first','one needle','work');await addNote('Synthetic second','<img src=x onerror=alert(1)> needle','ideas');
assert.equal(await page.locator('#noteList .row').count(),2);assert.equal(await page.locator('#noteList img').count(),0);pass('create multiple encrypted notes and escape markup');
await page.locator('#noteQuery').fill('needle');assert.equal(await page.locator('#noteList .row').count(),2);await page.locator('#noteCategory').selectOption('work');assert.equal(await page.locator('#noteList .row').count(),1);
await page.locator('#noteList .row').click();await page.locator('#noteTitle').fill('Synthetic edited');await page.locator('#sOk').click();await page.getByText('Synthetic edited',{exact:true}).waitFor();await page.locator('#noteCategory').selectOption('all');await page.locator('#noteQuery').fill('');pass('filter/search and edit selected note');
await tab('home');await page.locator('#q').fill('Synthetic edited');await page.locator('[data-note]').click();assert.equal(await page.locator('#noteTitle').inputValue(),'Synthetic edited');await page.locator('#sNo').click();pass('global search opens exact note');
await tab('docs');assert.equal(await page.locator('#docsList [data-doc]').count(),4);
await page.locator('#docsCategory').selectOption('business');assert.equal(await page.locator('#docsList [data-doc]').count(),1);assert.match(await page.locator('#docsList').innerText(),/الرخصة التجارية · ترف/);
await page.locator('#docsList [data-doc]').click();await page.locator('#f2').fill('2020-01-01');await page.locator('#sOk').click();await page.locator('#sheet').waitFor({state:'detached'});
await page.locator('#docsCategory').selectOption('all');await page.locator('#docsState').selectOption('due');assert.equal(await page.locator('#docsList [data-doc]').count(),1);
assert.match(await page.locator('#docsList').innerText(),/الرخصة التجارية/);pass('document classification and expiry filters preserve original index and legal name');
await page.locator('#docsState').selectOption('all');const [cal]=await Promise.all([page.waitForEvent('download'),page.locator('#toCal').click()]);const ics=fs.readFileSync(await cal.path(),'utf8');assert.match(ics,/TRIGGER:-P30D/);assert.match(ics,/TRIGGER:-P7D/);await page.locator('#sOk').click();pass('document reminders export as ICS with both alarms');
await tab('settings');assert.equal(await page.locator('#wipe').isVisible(),false);await page.locator('.org-danger summary').click();assert.equal(await page.locator('#wipe').isVisible(),true);pass('wipe requires deliberate expansion');
const [file]=await Promise.all([page.waitForEvent('download'),page.locator('#exp').click()]);const backup=fs.readFileSync(await file.path());assert.ok(!backup.includes('Synthetic edited')&&!backup.includes('Synthetic legacy quick'));pass('new notes and documents included in encrypted backup without plaintext');
await tab('notes');await page.getByText('Synthetic second',{exact:true}).click();page.once('dialog',d=>d.accept());await page.locator('#deleteNote').click();await page.locator('#sheet').waitFor({state:'detached'});assert.equal(await page.locator('#noteList .row').count(),1);
await page.locator('#importFile').setInputFiles({name:'synthetic.json',mimeType:'application/json',buffer:backup});await page.locator('#backupPIN').fill('123456');page.once('dialog',d=>d.accept());await page.locator('#sOk').click();await page.getByText('تم استرجاع النسخة.',{exact:false}).waitFor();await page.locator('#sOk').click();await pin();await tab('notes');assert.equal(await page.locator('#noteList .row').count(),2);assert.equal(await page.locator('#notes').inputValue(),'Synthetic legacy quick');pass('restore roundtrip recovers structured and legacy notes');
await tab('docs');await page.locator('#docsState').selectOption('due');assert.equal(await page.locator('#docsList [data-doc]').count(),1);pass('restore retains document category/date');
for(const width of [320,390,1280]){await page.setViewportSize({width,height:844});for(const name of ['docs','accounts','notes','settings','home']){await tab(name);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,name+' at '+width)}}pass('no horizontal overflow across five tabs at three widths');
await page.evaluate(()=>navigator.serviceWorker.ready);await ctx.setOffline(true);await page.reload();await page.locator('#go').waitFor();await pin();await tab('notes');assert.equal(await page.locator('#noteList .row').count(),2);pass('offline unlock and structured notes from versioned cache');
assert.deepEqual(errors,[]);pass('no uncaught browser errors');console.log('Organization checks: '+passes+'/'+passes);
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
