import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp,rm,readFile,stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encryptEvidence,decryptEvidence,writeEvidence,readEvidence,recoveryReport } from '../relay/archive-file.mjs';

const project='alpha',key=randomBytes(32).toString('hex');
const data={format:'team-relay-recovery-v1',project,revision:7,tasks:[
  {id:'done-task',state:'done',result:{reference:'example/project#1',head:'a'.repeat(40)}},
  {id:'queued-task',state:'queued',reference:'example/project#2'},
  {id:'running-task',state:'started',holder:'maker',reference:'example/project#3'},
],events:[],receipts:[],archives:[{batchId:'old-batch'}]};
test('encrypted evidence roundtrip, wrong key, wrong project and tamper rejection',()=>{
  const text=encryptEvidence(data,project,key);
  assert.equal(text.includes('example/project'),false);
  assert.equal(text.includes(project),false);
  assert.notEqual(text,encryptEvidence(data,project,key));
  assert.deepEqual(decryptEvidence(text,project,key),data);
  assert.throws(()=>decryptEvidence(text,'beta',key),/Invalid evidence/);
  assert.throws(()=>decryptEvidence(text,project,randomBytes(32).toString('hex')),/Invalid evidence/);
  const bad=JSON.parse(text),ct=Buffer.from(bad.ciphertext,'base64');ct[0]^=1;bad.ciphertext=ct.toString('base64');
  assert.throws(()=>decryptEvidence(JSON.stringify(bad),project,key),/Invalid evidence/);
  assert.throws(()=>encryptEvidence({...data,receipts:[{lease:'secret'}]},project,key),/Invalid evidence/);
});
test('private evidence file cannot overwrite old backup; recovered report never offers live import',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'relay-encrypted-evidence-'));
  try{
    const file=join(dir,'test.recovery.enc');await writeEvidence(file,data,project,key);
    const before=await readFile(file,'utf8');
    await assert.rejects(writeEvidence(file,{...data,revision:8},project,key),e=>e.code==='EEXIST');
    assert.equal(await readFile(file,'utf8'),before);
    assert.equal((await stat(file)).mode&0o777,0o600);
    const recovered=await readEvidence(file,project,key);
    const report=recoveryReport(recovered,project);
    assert.equal(report.liveImport,false);
    assert.deepEqual(report.reconcile.map(t=>t.id),['queued-task','running-task']);
    assert.equal(report.completed[0].id,'done-task');
  }finally{await rm(dir,{recursive:true,force:true});}
});
