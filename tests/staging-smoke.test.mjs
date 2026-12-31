import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { openLocal, listenLocal } from '../relay/local.mjs';
import { newFixture, runStagingSmoke, validateStagingOrigin, validateTokens, REQUEST_BUDGET } from '../relay/qa/staging-smoke.mjs';

async function withLocal(fn) {
  const fixture = newFixture();
  const store = openLocal(':memory:',{config:()=>fixture.config});
  // Only the staging project-path gate is emulated here; the actual Cloudflare
  // staging wrapper/RPC/rate limit is separately exercised by the workerd suite.
  const server = listenLocal({handler:req=>{
    if (!/^\/v1\/projects\/relay-qa(?:-other)?\/[a-z]+$/.test(new URL(req.url).pathname))
      return Response.json({ok:false,error:'staging_project_only'},{status:404});
    return store.handler(req);
  }},0);
  await once(server,'listening');
  try {
    const origin='http://127.0.0.1:'+server.address().port;
    await fn({fixture,request:(path,init)=>fetch(origin+path,init)});
  } finally { await new Promise(resolve=>server.close(resolve)); store.close(); }
}

test('cloud smoke CLI refuses production, lookalike, credentials, parameters and HTTP origins',()=>{
  const good='https://talal-hub-relay-staging.example-workers.workers.dev';
  assert.equal(validateStagingOrigin(good),good);
  for(const bad of [
    'https://talal-hub-relay.example-workers.workers.dev',
    'https://talal-hub-relay-staging.example.workers.dev.evil.example',
    'http://talal-hub-relay-staging.example.workers.dev',
    'https://talal-hub-relay-staging.example.workers.dev:8443',
    'https://talal-hub-relay-staging.example.workers.dev/anything',
    'https://talal-hub-relay-staging.example.workers.dev/?secret=x',
    'https://name@talal-hub-relay-staging.example.workers.dev',
  ]) assert.throws(()=>validateStagingOrigin(bad));
});
test('preflight demands five distinct well formed disposable credentials, never echoes them',()=>{
  const {tokens}=newFixture();
  assert.deepEqual(validateTokens(tokens),tokens);
  for(const input of [{...tokens,other:tokens.owner},{...tokens,other:'bad'},{...tokens,unexpected:tokens.other},{}]){
    assert.throws(()=>validateTokens(input),/five distinct/);
  }
});
test('synthetic smoke on actual loopback HTTP and SQLite: handoff, isolated work, review, approval, archive',async t=>{
  await withLocal(async({fixture,request})=>{
    const result=await runStagingSmoke({tokens:fixture.tokens,request});
    assert.equal(result.ok,true);assert.equal(result.completedTasks,4);assert.equal(result.archivedTasks,3);
    assert.ok(result.calls<=REQUEST_BUDGET);assert.ok(result.checks>=result.calls);
    t.diagnostic(JSON.stringify(result));
    assert.ok(Object.values(fixture.tokens).every(v=>!JSON.stringify(result).includes(v)));
  });
});
test('smoke stops before creating tasks if the staging project gate is absent, and sanitizes transport failure',async()=>{
  const {tokens}=newFixture();
  let calls=0;
  await assert.rejects(runStagingSmoke({tokens,request:async()=>{calls++;return Response.json({ok:true,result:{}},{status:200});}}),/unexpected status/);
  assert.equal(calls,1);
  await assert.rejects(runStagingSmoke({tokens,request:async()=>{throw new Error(tokens.owner);}}),error=>error.message==='Synthetic staging transport failed: status'&&!error.message.includes(tokens.owner));
});
test('smoke refuses a second run on a namespace with previous synthetic evidence',async()=>{
  await withLocal(async({fixture,request})=>{
    const result=await runStagingSmoke({tokens:fixture.tokens,request});assert.equal(result.ok,true);
    const snapshot = async () => {
      const r=await request('/v1/projects/relay-qa/snapshot',{method:'POST',headers:{authorization:'Bearer '+fixture.tokens.owner,'content-type':'application/json'},body:'{}'});
      const {result:s}=await r.json(); delete s.capturedAt; return s;
    };
    const before=await snapshot();
    let calls=0;
    await assert.rejects(runStagingSmoke({tokens:fixture.tokens,request:(p,i)=>{calls++;return request(p,i);}}),/clean isolated QA namespaces/);
    assert.equal(calls,6);
    assert.deepEqual(await snapshot(),before);
  });
});
