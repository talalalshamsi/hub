const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const base=process.env.HUB_TEST_URL||'http://127.0.0.1:8765';
const options={viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true};
const snapshot=page=>page.evaluate(()=>['hub.salt','hub.data','hub.wrap','hub.bio','hub.fail'].map(k=>localStorage.getItem(k)));
async function pin(page,value){for(const n of value)await page.locator('[data-k="'+n+'"]').click();await page.locator('#go').click();}
async function upload(page,buffer){await page.locator('#importFile').setInputFiles({name:'synthetic-backup.json',mimeType:'application/json',buffer});await page.locator('#backupPIN').waitFor();}
async function submit(page,pin){await page.locator('#backupPIN').fill(pin);await page.locator('#sOk').click();}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
  try{
    const context=await browser.newContext(options),page=await context.newPage();
    await page.goto(base);await pin(page,'123456');await pin(page,'123456');
    await page.locator('[data-tab=notes]').click();await page.locator('textarea').fill('Synthetic backup note');await page.waitForTimeout(500);
    await page.locator('[data-tab=settings]').click();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#exp').click()]);
    const backup=fs.readFileSync(await download.path());
    await page.locator('[data-tab=notes]').click();await page.locator('textarea').fill('Synthetic current note');await page.waitForTimeout(500);
    const before=await snapshot(page);
    const bad=Buffer.from(JSON.stringify({app:'hub',salt:'invalid',data:{iv:'invalid',ct:'invalid'}}));
    await upload(page,bad);await submit(page,'123456');
    await page.locator('#backupError').getByText('تعذّر التحقق أو الاسترجاع.',{exact:false}).waitFor();
    assert.deepEqual(await snapshot(page),before);await page.locator('#sNo').click();
    assert.equal(await page.locator('textarea').inputValue(),'Synthetic current note');
    console.log('PASS malformed backup preserves existing vault');
    await upload(page,backup);await submit(page,'654321');
    await page.locator('#backupError').getByText('تعذّر التحقق أو الاسترجاع.',{exact:false}).waitFor();
    assert.deepEqual(await snapshot(page),before);
    console.log('PASS wrong backup PIN preserves existing vault');
    page.once('dialog',d=>d.dismiss());await submit(page,'123456');
    await page.locator('#sOk').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#sOk').disabled);
    assert.deepEqual(await snapshot(page),before);
    console.log('PASS cancel after validation preserves existing vault');
    page.once('dialog',d=>d.accept());await submit(page,'123456');
    await page.getByText('تم استرجاع النسخة.',{exact:false}).waitFor();await page.locator('#sOk').click();
    await pin(page,'123456');await page.locator('[data-tab=notes]').click();
    assert.equal(await page.locator('textarea').inputValue(),'Synthetic backup note');
    console.log('PASS verified backup restores original encrypted notes');
    await context.close();
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
