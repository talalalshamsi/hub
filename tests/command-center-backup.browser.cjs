const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium,webkit} = require('playwright');
const isWebKit=process.env.HUB_BROWSER==='webkit';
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
  const browser=await (isWebKit?webkit:chromium).launch(isWebKit?{headless:true}:{executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
  try{
    const source=await context(browser), page=await source.newPage();
    await page.goto(base); await pin(page); await pin(page);
    await page.locator('#commandCenter').waitFor();
    await addTask(page,'incira-pro','Synthetic INCIRA backup sentinel');
    await addTask(page,'my-home','Synthetic HOME backup sentinel');
    await page.locator('#cc-add-project').click();
    await page.locator('#cc-project-form [name=name]').fill('Synthetic custom backup project');
    await page.locator('#cc-project-form button[type=submit]').click();
    await page.locator('#cc-detail').getByRole('heading',{name:'Synthetic custom backup project'}).waitFor();
    const customId=await page.locator('.cc-project.selected [data-cc-project]').getAttribute('data-cc-project');
    await addTask(page,customId,'Synthetic custom backup record');
    await addTask(page,'incira-studio','Synthetic studio backup record');
    await page.locator('#subHome').click();
    await page.locator('#subAdd').click();
    await page.locator('#subName').fill('Synthetic subscription backup sentinel');
    await page.locator('#subAmount').fill('42');
    await page.locator('#subDate').fill(await page.evaluate(()=>HubSubscriptions.today()));
    await page.locator('#sOk').click();await page.locator('#sheet').waitFor({state:'detached'});
    await page.locator('[data-tab=notes]').click();
    await page.locator('textarea').fill('Synthetic legacy note');
    await page.waitForTimeout(500);
    await page.locator('[data-tab=settings]').click();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#exp').click()]);
    const buffer=fs.readFileSync(await download.path());
    const text=buffer.toString('utf8'), parsed=JSON.parse(text);
    assert.equal(parsed.app,'hub'); assert.ok(parsed.data.ct&&parsed.data.iv&&parsed.wrap);
    assert.doesNotMatch(text,/Synthetic INCIRA backup sentinel|Synthetic HOME backup sentinel|Synthetic legacy note|Synthetic subscription backup sentinel|Synthetic custom backup project|Synthetic custom backup record|Synthetic studio backup record/);
    console.log('PASS encrypted download contains no plaintext project records or notes');
    await source.close();
    const target=await context(browser), restored=await target.newPage();
    await restored.goto(base);
    await restored.locator('#importFile').setInputFiles({name:'synthetic-backup.json',mimeType:'application/json',buffer});
    await restored.locator('#backupPIN').fill('123456');restored.once('dialog',d=>d.accept());await restored.locator('#sOk').click();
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
    await restored.locator('[data-cc-project="'+customId+'"]').click();
    assert.equal(await restored.locator('#cc-detail').getByRole('heading',{name:'Synthetic custom backup project'}).count(),1);
    assert.equal(await restored.locator('#cc-records').getByText('Synthetic custom backup record',{exact:true}).count(),1);
    assert.equal(await restored.locator('#cc-records').getByText('Synthetic studio backup record',{exact:true}).count(),0);
    await restored.locator('[data-cc-project="incira"]').click();await restored.locator('.cc-incira-nav [data-cc-workspace="incira-studio"]').click();
    assert.equal(await restored.locator('#cc-records').getByText('Synthetic studio backup record',{exact:true}).count(),1);
    assert.equal(await restored.locator('#cc-records').getByText('Synthetic custom backup record',{exact:true}).count(),0);
    console.log('PASS encrypted backup restores custom project and new INCIRA area independently');
    await restored.locator('[data-tab=notes]').click();
    assert.equal(await restored.locator('textarea').inputValue(),'Synthetic legacy note');
    console.log('PASS encrypted backup restores legacy notes');
    await restored.locator('[data-tab=home]').click();await restored.locator('#subHome').click();
    assert.equal(await restored.locator('.sub-event-main').getByText('Synthetic subscription backup sentinel',{exact:true}).count(),1);
    console.log('PASS the same encrypted backup restores subscriptions and isolated project records');
    const legacy=await restored.evaluate(async()=>{
      const salt=crypto.getRandomValues(new Uint8Array(16)),key=await deriveKey('123456',salt);
      const plain={sections:{projects:[{t:'Synthetic legacy link',s:'test',u:'https://example.test/'}]},members:[{name:'Synthetic legacy member',docs:[{t:'Legacy attachment',p:['legacy-synth-file']}]}],notes:'Synthetic legacy v1 note'};
      const f={id:'legacy-synth-file',m:await aesEnc(key,enc.encode(JSON.stringify({type:'text/plain',name:'synthetic.txt'}))),...await aesEnc(key,enc.encode('Synthetic attachment content'))};
      return {app:'hub',v:1,salt:b64(salt),data:await aesEnc(key,enc.encode(JSON.stringify(plain))),files:[f]};
    });
    await restored.locator('#importFile').setInputFiles({name:'synthetic-v1.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
    await restored.locator('#backupPIN').fill('123456');restored.once('dialog',d=>d.accept());await restored.locator('#sOk').click();
    await restored.getByText('تم استرجاع النسخة.',{exact:false}).waitFor();await restored.locator('#sOk').click();await pin(restored);
    await restored.locator('[data-tab=notes]').click();assert.equal(await restored.locator('textarea').inputValue(),'Synthetic legacy v1 note');
    await restored.locator('[data-tab=home]').click();
    await restored.locator('#commandCenter').waitFor();assert.equal(await restored.locator('.cc-project').count(),6);
    assert.equal(await restored.getByText('Synthetic legacy link',{exact:true}).count(),1);
    await restored.locator('#subHome').click();assert.equal(await restored.locator('.sub-event-main').count(),0);
    assert.equal(await restored.evaluate(async()=>await (await getFile('legacy-synth-file')).blob.text()),'Synthetic attachment content');
    assert.ok(await restored.evaluate(()=>Boolean(localStorage.getItem(LS_WRAP))));
    console.log('PASS legacy v1 backup migrates to the unified vault without losing notes, links, or attachments');
    await target.close();
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
