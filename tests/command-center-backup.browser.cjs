const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const base = process.env.HUB_TEST_URL || 'http://127.0.0.1:8765';
const options = {viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true};
async function pin(page){
  for(const key of '123456') await page.locator('[data-k="'+key+'"]').click();
  await page.locator('#go').click();
}
async function context(browser){
  const ctx = await browser.newContext(options);
  await ctx.route('https://api.github.com/**', route=>route.abort());
  return ctx;
}
async function addTask(page, project, title){
  if(project.startsWith('incira-')){
    await page.locator('[data-cc-project="incira"]').click();
    await page.locator('.cc-incira-nav [data-cc-workspace="'+project+'"]').click();
  } else await page.locator('[data-cc-project="'+project+'"]').click();
  await page.locator('[data-cc-action="add"]').click();
  const form=page.locator('#cc-item-form');
  await form.locator('[name=title]').fill(title);
  await form.locator('[name=cat]').selectOption('task');
  await form.locator('[name=status]').selectOption('pending');
  await form.locator('button[type=submit]').click();
  await page.getByText('تم حفظ السجل.',{exact:true}).waitFor();
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
  try{
    const source=await context(browser), page=await source.newPage();
    await page.goto(base); await pin(page); await pin(page);
    await page.locator('#commandCenter').waitFor();
    await addTask(page,'incira-pro','Synthetic INCIRA backup sentinel');
    await addTask(page,'my-home','Synthetic HOME backup sentinel');
    await page.locator('[data-tab=notes]').click();
    await page.locator('textarea').fill('Synthetic legacy note');
    await page.waitForTimeout(500);
    await page.locator('[data-tab=settings]').click();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#exp').click()]);
    const buffer=fs.readFileSync(await download.path());
    const text=buffer.toString('utf8'), parsed=JSON.parse(text);
    assert.equal(parsed.app,'hub'); assert.ok(parsed.data.ct&&parsed.data.iv&&parsed.wrap);
    assert.doesNotMatch(text,/Synthetic INCIRA backup sentinel|Synthetic HOME backup sentinel|Synthetic legacy note/);
    console.log('PASS encrypted download contains no plaintext project records or notes');
    await source.close();
    const target=await context(browser), restored=await target.newPage();
    await restored.goto(base);
    await restored.locator('#importFile').setInputFiles({name:'synthetic-backup.json',mimeType:'application/json',buffer});
    await restored.getByText('تم استرجاع النسخة.',{exact:false}).waitFor();
    await restored.locator('#sOk').click(); await pin(restored);
    await restored.locator('#commandCenter').waitFor();
    await restored.locator('[data-cc-project="incira"]').click();
    await restored.locator('.cc-incira-nav [data-cc-workspace="incira-pro"]').click();
    assert.equal(await restored.locator('.cc-item').getByText('Synthetic INCIRA backup sentinel',{exact:true}).count(),1);
    assert.equal(await restored.locator('.cc-item').getByText('Synthetic HOME backup sentinel',{exact:true}).count(),0);
    await restored.locator('[data-cc-project="my-home"]').click();
    assert.equal(await restored.locator('.cc-item').getByText('Synthetic HOME backup sentinel',{exact:true}).count(),1);
    assert.equal(await restored.locator('.cc-item').getByText('Synthetic INCIRA backup sentinel',{exact:true}).count(),0);
    console.log('PASS encrypted backup restores both independent project workspaces');
    await restored.locator('[data-tab=notes]').click();
    assert.equal(await restored.locator('textarea').inputValue(),'Synthetic legacy note');
    console.log('PASS encrypted backup restores legacy notes');
    await target.close();
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
