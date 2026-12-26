const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,webkit}=require('playwright');
const isWebKit=process.env.HUB_BROWSER==='webkit';
const base=process.env.HUB_TEST_URL||'http://127.0.0.1:8765';
const options={viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true};
const snapshot=page=>page.evaluate(()=>['hub.salt','hub.data','hub.wrap','hub.bio','hub.fail'].map(k=>localStorage.getItem(k)));
async function pin(page,value){for(const n of value)await page.locator('[data-k="'+n+'"]').click();await page.locator('#go').click();}
async function upload(page,buffer){await page.locator('#importFile').setInputFiles({name:'synthetic-backup.json',mimeType:'application/json',buffer});await page.locator('#backupPIN').waitFor();}
async function submit(page,pin){await page.locator('#backupPIN').fill(pin);await page.locator('#sOk').click();}
(async()=>{
  const browser=await (isWebKit?webkit:chromium).launch(isWebKit?{headless:true}:{executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
  try{
    const context=await browser.newContext(options);await context.route('https://api.github.com/**',route=>route.abort());const page=await context.newPage();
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
    // Real second page in the same browser context: no second active vault session.
    const second=await context.newPage();await second.goto(base);
    await second.locator('#vaultRetry').waitFor();
    assert.equal(await second.locator('#go').count(),0);
    assert.equal(await second.locator('[data-tab=notes]').count(),0);
    console.log('PASS second tab blocked while the first owns the vault');
    await page.locator('textarea').fill('Synthetic note before interrupted restore');await page.waitForTimeout(500);
    await page.evaluate(async j=>{
      const previous=readVaultMeta(),previousFiles=await allFiles();
      const target={[LS_SALT]:j.salt,[LS_DATA]:JSON.stringify(j.data),[LS_WRAP]:JSON.stringify(j.wrap),[LS_BIO]:null,[LS_FAIL]:null};
      // Simulate interruption after the atomic IDB transaction but during the metadata mirror.
      await replaceFileStore(j.files||[],{id:RESTORE_MARKER,version:1,previous,target,previousFiles});
      localStorage.setItem(LS_DATA,'synthetic interrupted metadata');
    },JSON.parse(backup.toString('utf8')));
    await page.close();await second.locator('#vaultRetry').click();
    await second.locator('#go').waitFor();await pin(second,'123456');
    await second.locator('[data-tab=notes]').click();
    assert.equal(await second.locator('textarea').inputValue(),'Synthetic backup note');
    assert.equal(await second.evaluate(async()=>Boolean(await restoreMarker())),false);
    console.log('PASS startup recovers an interrupted journal and releases the second tab');
    // A pre-existing v1 vault upgrades its attachments with the same transaction as its metadata.
    await second.evaluate(async()=>{
      const salt=crypto.getRandomValues(new Uint8Array(16)),key=await deriveKey('123456',salt);
      const old={sections:{projects:[]},members:[{name:'Synthetic',docs:[{t:'Test',p:['legacy-file']}]}],notes:'Synthetic pre-existing v1 note'};
      const f={id:'legacy-file',m:await aesEnc(key,enc.encode(JSON.stringify({type:'text/plain',name:'legacy.txt'}))),...await aesEnc(key,enc.encode('Legacy file bytes'))};
      await replaceFileStore([f],null);
      localStorage.setItem(LS_SALT,b64(salt));localStorage.setItem(LS_DATA,JSON.stringify(await aesEnc(key,enc.encode(JSON.stringify(old)))));
      localStorage.removeItem(LS_WRAP);
    });
    await second.close();const migrated=await context.newPage();await migrated.goto(base);await pin(migrated,'123456');
    await migrated.locator('[data-tab=notes]').click();assert.equal(await migrated.locator('textarea').inputValue(),'Synthetic pre-existing v1 note');
    assert.equal(await migrated.evaluate(async()=>await (await getFile('legacy-file')).blob.text()),'Legacy file bytes');
    assert.ok(await migrated.evaluate(()=>Boolean(localStorage.getItem(LS_WRAP))));
    console.log('PASS pre-existing legacy vault upgrade preserves encrypted attachments');
    await context.close();
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
