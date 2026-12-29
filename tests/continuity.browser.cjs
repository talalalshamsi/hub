'use strict';
const assert=require('node:assert/strict'),{chromium,webkit}=require('playwright');
const fs=require('node:fs');const engine=process.env.HUB_BROWSER==='webkit'?webkit:chromium;
(async()=>{
 const browser=await engine.launch(engine===chromium?{headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']}:{headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('https://api.github.com/**',r=>r.abort());
 const pin=async(p=page)=>{for(const n of '123456')await p.locator('[data-k="'+n+'"]').click();await p.locator('#go').click()};
 const base=process.env.HUB_TEST_URL||'http://127.0.0.1:8765';
 try{
  await page.goto(base);await pin();await pin();await page.locator('#commandCenter').waitFor();
  const ops=page.locator('#cc-operations');
  const count=async(state)=>Number(await ops.locator('[data-cc-continuity='+state+'] strong').innerText());
  await page.locator('#cc-team summary').click();
  async function availability(member,state){const f=page.locator('#cc-team-form');await f.locator('[name=member]').selectOption(member);await f.locator('[name=availability]').selectOption(state);await f.locator('button[type=submit]').click();await page.getByText('تم تسجيل الحالة يدوياً.',{exact:true}).waitFor()}
  await availability('claude','unavailable');await availability('gemini','available');
  await page.locator('[data-cc-project=talal-hub]').click();
  async function add({title,person='claude',cat='task',mode='parallel',status='pending',dep,checkpoint=''}){await page.locator('[data-cc-action=add]').click();const f=page.locator('#cc-item-form');await f.locator('[name=title]').fill(title);await f.locator('[name=person]').selectOption(person);await f.locator('[name=cat]').selectOption(cat);await f.locator('[name=workflowMode]').selectOption(mode);await f.locator('[name=status]').selectOption(status);if(dep)await f.locator('[name=dependsOn]').selectOption({label:dep});await f.locator('[name=checkpoint]').fill(checkpoint);await f.locator('button[type=submit]').click();await page.getByText('تم حفظ السجل.',{exact:true}).waitFor()}
  await add({title:'Synthetic absent task',status:'active',checkpoint:'Synthetic original checkpoint'});
  await add({title:'Synthetic independent task',person:'gemini'});
  await add({title:'Synthetic mandatory review',cat:'test',mode:'review',status:'review',person:'gemini'});
  await add({title:'Synthetic dependent work',person:'gemini',dep:'Synthetic mandatory review'});
  assert.equal(await count('ready'),1);assert.equal(await count('handoff'),1);assert.equal(await count('gate'),1);assert.equal(await count('blocked'),1);
  await ops.locator('[data-cc-continuity=ready]').click();assert.equal(await ops.locator('.cc-ops-row').count(),1);assert.match(await ops.locator('.cc-ops-row').innerText(),/Synthetic independent task/);
  console.log('PASS unavailable member does not hold unrelated ready work');
  await ops.locator('[data-cc-continuity=handoff]').click();await ops.locator('.cc-ops-row').click();let form=page.locator('#cc-item-form');
  await form.locator('[name=person]').selectOption('gemini');await form.locator('[name=status]').selectOption('pending');await form.locator('button[type=submit]').click();await page.getByText('حدّث نقطة التسليم بما تم فعلاً وما بقي قبل نقل المسؤولية.',{exact:true}).waitFor();
  await form.locator('[name=checkpoint]').fill('Synthetic new checkpoint: continue next step');page.once('dialog',d=>d.dismiss());await form.locator('button[type=submit]').click();assert.equal(await count('handoff'),1);
  page.once('dialog',d=>d.accept());await form.locator('button[type=submit]').click();await page.getByText('تم حفظ السجل.',{exact:true}).waitFor();assert.equal(await count('handoff'),0);assert.equal(await count('ready'),2);
  console.log('PASS reassignment requires updated checkpoint and owner confirmation');
  await ops.locator('[data-cc-continuity=blocked]').click();await ops.locator('.cc-ops-row').click();form=page.locator('#cc-item-form');await form.locator('[name=status]').selectOption('active');await form.locator('button[type=submit]').click();await page.getByText('لا تبدأ أو تكمل هذا السجل قبل إكمال تبعياته بالدليل.',{exact:true}).waitFor();
  await form.locator('[name=dependsOn]').selectOption([]);await form.locator('button[type=submit]').click();await page.getByText('لا يمكن إسقاط تبعية مراجعة أو قرار غير مكتمل.',{exact:true}).waitFor();
  await ops.locator('[data-cc-continuity=gate]').click();await ops.locator('.cc-ops-row').click();form=page.locator('#cc-item-form');await form.locator('[name=status]').selectOption('done');await form.locator('[name=evidence]').fill('Synthetic reviewed evidence');await form.locator('button[type=submit]').click();await page.getByText('تم حفظ السجل.',{exact:true}).waitFor();assert.equal(await count('gate'),0);assert.equal(await count('blocked'),0);assert.equal(await count('ready'),3);
  console.log('PASS mandatory review gates dependent work until recorded evidence, independent work unaffected');
  const raw=await page.evaluate(()=>localStorage.getItem('hub.data'));assert.doesNotMatch(raw,/Synthetic (absent task|new checkpoint|mandatory review)/);
  await page.reload();await pin();await page.locator('#commandCenter').waitFor();assert.equal(await count('ready'),3);
  await page.locator('[data-cc-project=talal-hub]').click();assert.match(await page.locator('#cc-records').innerText(),/Synthetic new checkpoint/);
  await page.locator('[data-tab=settings]').click();const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#exp').click()]);const buffer=fs.readFileSync(await download.path());assert.doesNotMatch(buffer.toString(),/Synthetic new checkpoint|Synthetic mandatory review/);
  const restoredCtx=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});const restored=await restoredCtx.newPage();await restoredCtx.route('https://api.github.com/**',r=>r.abort());await restored.goto(base);await restored.locator('#importFile').setInputFiles({name:'continuity.json',mimeType:'application/json',buffer});await restored.locator('#backupPIN').fill('123456');restored.once('dialog',d=>d.accept());await restored.locator('#sOk').click();await restored.getByText('تم استرجاع النسخة.',{exact:false}).waitFor();await restored.locator('#sOk').click();await pin(restored);await restored.locator('#commandCenter').waitFor();assert.equal(await restored.locator('[data-cc-continuity=ready] strong').innerText(),'3');await restored.locator('[data-cc-project=talal-hub]').click();assert.match(await restored.locator('#cc-records').innerText(),/Synthetic new checkpoint/);await restoredCtx.close();
  console.log('PASS encrypted reload and backup/restore retain team state and checkpoint');
  await page.locator('[data-tab=home]').click();for(const width of [320,390,1280]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`overflow ${width}`)};
  assert.deepEqual(errors,[]);console.log('PASS responsive layout and no uncaught errors');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
