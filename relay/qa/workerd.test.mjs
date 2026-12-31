import { Miniflare } from 'miniflare';
import { runStagingSmoke, REQUEST_BUDGET } from './staging-smoke.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes, createHash } from 'node:crypto';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const modules = Object.fromEntries(await Promise.all(
  ['staging.mjs','worker.mjs','http.mjs','queue.mjs','storage.mjs','archive.mjs','archive-sql.mjs'].map(async name =>
    [name, { type: 'esm', contents: await readFile(join(root, name), 'utf8') }])
));
const HEAD='a'.repeat(40);
const REF='example/project#1';
const workersName='relay-runtime-test';
const project='relay-qa';
const otherProject='relay-qa-other';
const users=[
  {id:'owner',role:'owner',projects:{[project]:['approval'],[otherProject]:['approval']}},
  {id:'maker',role:'agent',projects:{[project]:['work','review']}},
  {id:'backup',role:'agent',projects:{[project]:['work']}},
  {id:'reviewer',role:'agent',projects:{[project]:['review']}},
  {id:'other',role:'agent',projects:{[otherProject]:['work']}},
];
const tokens=Object.fromEntries(users.map(u=>[u.id,randomBytes(32).toString('hex')]));
const config=JSON.stringify(users.map(u=>({...u,digest:createHash('sha256').update(tokens[u.id]).digest('hex')})));
function runtime({ dir, until = new Date(Date.now()+1800000).toISOString(), auth = config, rate=50 }={}) {
  return new Miniflare({host:'127.0.0.1',telemetry:{enabled:false},enableDevRegistry:false,unsafeInspectDurableObjects:true,
    resourcePersistencePath:dir,workers:[{config:{
      name:workersName,compatibilityDate:'2026-12-17',
      manifest:{mainModule:'staging.mjs',modulesRoot:root,modules},
      exports:{TeamQueue:{type:'durable-object',storage:'sqlite'}},
      env:{
        TEAM_QUEUE:{type:'durable-object',worker:workersName,exportName:'TeamQueue'},
        TEAM_AUTH_JSON:{type:'text',value:auth},
        STAGING_UNTIL:{type:'text',value:until},
        STAGING_RATE_LIMIT:{type:'rate-limit',namespace:'101',simple:{limit:rate,period:60}},
      },
    }}]});
}
async function call(mf,actor,action,input={},p=project,extra={}) {
  const r=await mf.dispatchFetch('http://localhost/v1/projects/'+p+'/'+action,{method:'POST',
    headers:{authorization:'Bearer '+(tokens[actor]??actor),'content-type':'application/json',...extra},body:JSON.stringify(input)});
  return {status:r.status,b:await r.json()};
}
async function ok(...a) { const r=await call(...a);assert.equal(r.status,200,JSON.stringify(r.b));return r.b.result; }
async function denied(status,code,...a) { const r=await call(...a);assert.equal(r.status,status);assert.equal(r.b.error,code); }
const lease=r=>({taskId:r.task.id,lease:r.lease});
const create=(mf,overrides={})=>ok(mf,'owner','create',{id:'task-a',kind:'work',reference:REF,primary:'maker',fallback:['backup'],fallbackSeconds:0,...overrides});
const claim=(mf,actor,requestId='request-a')=>ok(mf,actor,'claim',{requestId});
const start=async(mf,actor,r)=>{await ok(mf,actor,'ack',lease(r));await ok(mf,actor,'start',lease(r));};
const complete=(mf,actor,r,extra={})=>ok(mf,actor,'complete',{...lease(r),head:HEAD,reference:REF,...extra});

test('workerd: real RPC and SQLite authorization, concurrent claims, restart, independent review and owner approval',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'relay-workerd-'));
  let mf;
  try{
    mf=runtime({dir});
    await denied(401,'unauthorized',mf,randomBytes(32).toString('hex'),'status');
    await denied(403,'project_forbidden',mf,'other','claim',{requestId:'a'});
    await denied(403,'owner_required',mf,'maker','status');
    await denied(403,'browser_origin_not_allowed',mf,'owner','status',{},project,{origin:'https://example.invalid'});
    await denied(404,'staging_project_only',mf,'owner','status',{},'production');
    const initial=await create(mf);
    assert.deepEqual(await create(mf),initial);
    const results=await Promise.all(['maker','backup'].map(async who=>({who,r:await claim(mf,who)})));
    const wins=results.filter(x=>x.r.task);
    assert.equal(wins.length,1);
    const {who,r}=wins[0];
    assert.equal((await claim(mf,who)).lease,r.lease);
    assert.equal(JSON.stringify(await ok(mf,'owner','status')).includes(r.lease),false);
    await denied(409,'lease_or_state_conflict',mf,who,'start',lease(r));
    await start(mf,who,r);
    await mf.dispose();
    mf=runtime({dir});
    assert.equal((await claim(mf,who)).lease,r.lease);
    assert.equal((await ok(mf,'owner','status',{},otherProject)).tasks.length,0);
    assert.equal((await complete(mf,who,r)).state,'done');
    await denied(409,'stale_claim_receipt',mf,who,'claim',{requestId:'request-a'});
    if(who==='maker') await denied(400,'independent_reviewer_required',mf,'owner','create',{
      id:'bad-review',kind:'review',primary:'maker',reference:REF,dependencies:['task-a'],expectedHead:HEAD});
    await ok(mf,'owner','create',{id:'review',kind:'review',primary:'reviewer',reference:REF,dependencies:['task-a'],expectedHead:HEAD});
    const rr=await claim(mf,'reviewer');await start(mf,'reviewer',rr);
    await denied(409,'head_mismatch',mf,'reviewer','complete',{...lease(rr),head:'b'.repeat(40),reference:REF,verdict:'pass'});
    await complete(mf,'reviewer',rr,{verdict:'pass'});
    await ok(mf,'owner','create',{id:'approval',kind:'approval',primary:'owner',reference:REF,dependencies:['review'],expectedHead:HEAD});
    const ar=await claim(mf,'owner');await start(mf,'owner',ar);await complete(mf,'owner',ar,{verdict:'approved'});
    assert.deepEqual((await ok(mf,'owner','status')).tasks.map(t=>t.state),['done','done','done']);
  }finally{if(mf)await mf.dispose();await rm(dir,{recursive:true,force:true});}
});
test('workerd: expired started lease enters handoff, no duplicate execution, separate task proceeds',async()=>{
  const mf=runtime();
  try{
    await create(mf);
    const r=await claim(mf,'maker');await start(mf,'maker',r);
    // Local-only fixture control: simulate lease expiry by editing the synthetic SQLite row.
    // No test bypass is exposed by the Worker or deployed API.
    const storage=await mf.unsafeGetDurableObjectStorage(workersName,'TeamQueue',{name:project});
    const [row]=await storage.exec('SELECT body FROM queue_state WHERE id=1');
    const state=JSON.parse(row.body);state.tasks[0].expiresAt=Date.now()-1;
    await storage.exec('UPDATE queue_state SET body=? WHERE id=1',JSON.stringify(state));
    assert.equal((await claim(mf,'backup')).task,null);
    assert.equal((await ok(mf,'owner','status')).tasks[0].state,'handoff');
    await create(mf,{id:'independent',primary:'backup',fallback:[]});
    assert.equal((await claim(mf,'backup','request-b')).task.id,'independent');
    await denied(409,'lease_or_state_conflict',mf,'maker','complete',{...lease(r),head:HEAD,reference:REF});
    await ok(mf,'owner','recover',{taskId:'task-a',checkpoint:REF,next:'maker'});
    assert.equal((await claim(mf,'maker','request-b')).task.id,'task-a');
  }finally{await mf.dispose();}
});
test('workerd: staging expiry, misconfigured auth, and rate limiting fail closed',async()=>{
  const closed=runtime({until:new Date(Date.now()-1000).toISOString()});
  try{await denied(503,'staging_disabled',closed,'owner','status');}finally{await closed.dispose();}
  const unconfigured=runtime({auth:''});
  try{await denied(503,'auth_unconfigured',unconfigured,'owner','status');}finally{await unconfigured.dispose();}
  const capped=runtime({rate:1});
  try{
    await ok(capped,'owner','status');
    await denied(429,'staging_rate_limited',capped,'owner','status');
  }finally{await capped.dispose();}
});

test('workerd: archive transaction survives restart, redacts lease, isolates projects and prevents task/receipt replay',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'relay-workerd-archive-'));let mf;
  try{
    mf=runtime({dir});await create(mf);
    const r=await claim(mf,'maker');await start(mf,'maker',r);await complete(mf,'maker',r);
    await denied(403,'owner_required',mf,'maker','snapshot');
    const pv=await ok(mf,'owner','archivepreview',{taskIds:['task-a']});
    const input={batchId:'archive-a',taskIds:pv.taskIds,expectedRevision:pv.revision,completionSequences:pv.completionSequences,confirm:'archive_completed'};
    await create(mf,{id:'independent'});
    const result=await ok(mf,'owner','archivecommit',input);
    assert.equal(result.taskCount,1);
    await mf.dispose();mf=runtime({dir});
    assert.deepEqual(await ok(mf,'owner','archivecommit',input),result);
    const a=await ok(mf,'owner','archiveget',{batchId:'archive-a'});
    assert.equal(a.tasks[0].result.head,HEAD);
    assert.equal(JSON.stringify(a).includes(r.lease),false);
    assert.equal((await ok(mf,'owner','archivelist')).batches.length,1);
    await denied(404,'archive_not_found',mf,'owner','archiveget',{batchId:'archive-a'},otherProject);
    await denied(409,'archived_task_id',mf,'owner','create',{id:'task-a',kind:'work',reference:REF,primary:'maker'});
    await denied(409,'archived_claim_receipt',mf,'maker','claim',{requestId:'request-a'});
    assert.equal((await claim(mf,'maker','request-b')).task.id,'independent');
  }finally{if(mf)await mf.dispose();await rm(dir,{recursive:true,force:true});}
});

test('workerd: deployment smoke exercises real staging wrapper and isolated synthetic end-to-end handoff',async()=>{
  const mf=runtime();
  try{
    const report=await runStagingSmoke({tokens,request:(path,init)=>mf.dispatchFetch('http://localhost'+path,init)});
    assert.equal(report.ok,true);
    assert.equal(report.completedTasks,4);
    assert.equal(report.archivedTasks,3);
    assert.ok(report.calls<=REQUEST_BUDGET);
  }finally{await mf.dispose();}
});
