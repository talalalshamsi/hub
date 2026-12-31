import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { openLocal, listenLocal } from '../relay/local.mjs';

const accounts = [
  { id: 'owner', role: 'owner', projects: { alpha: ['approval'], beta: ['approval'] } },
  { id: 'maker', role: 'agent', projects: { alpha: ['work', 'review'] } },
  { id: 'backup', role: 'agent', projects: { alpha: ['work', 'review'] } },
  { id: 'reviewer', role: 'agent', projects: { alpha: ['review'] } },
  { id: 'other', role: 'agent', projects: { beta: ['work'] } },
];
const tokens = Object.fromEntries(accounts.map(a => [a.id, randomBytes(32).toString('hex')]));
const config = JSON.stringify(accounts.map(a => ({ ...a, digest: createHash('sha256').update(tokens[a.id]).digest('hex') })));
const HEAD = 'a'.repeat(40), OTHER = 'b'.repeat(40), REF = 'example/project#1';
function fixture(t, opts = {}) {
  let now = 1_000_000_000;
  let store = openLocal(opts.path ?? ':memory:', { config: opts.config ?? (() => config), clock: () => now });
  t.after(() => store.close());
  const call = async (user, action, input = {}, project = 'alpha', extra = {}) => {
    const response = await store.handler(new Request('http://localhost/v1/projects/' + project + '/' + action, {
      method: 'POST', headers: {
        authorization: 'Bearer ' + (tokens[user] ?? user), 'content-type': 'application/json', ...extra,
      }, body: JSON.stringify(input),
    }));
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return [response.status, await response.json()];
  };
  const ok = async (...args) => { const [status, b] = await call(...args); assert.equal(status, 200, JSON.stringify(b)); return b.result; };
  const error = async (status, code, ...args) => {
    const [actual, body] = await call(...args); assert.equal(actual, status); assert.deepEqual(body, { ok: false, error: code });
  };
  const create = (overrides = {}) => ok('owner', 'create', {
    id: 'task-a', kind: 'work', reference: REF, primary: 'maker', fallback: ['backup'], fallbackSeconds: 60, ...overrides,
  });
  const claim = (user, requestId = 'request-a') => ok(user, 'claim', { requestId });
  const lease = r => ({ taskId: r.task.id, lease: r.lease });
  const start = async (user, r) => { await ok(user, 'ack', lease(r)); await ok(user, 'start', lease(r)); };
  const complete = (user, r, data = {}) => ok(user, 'complete', { ...lease(r), reference: REF, head: HEAD, ...data });
  return { call, ok, error, create, claim, lease, start, complete, advance: ms => now += ms,
    restart: () => { store.close(); store = openLocal(opts.path, { config: () => config, clock: () => now }); }, get store() { return store; } };
}

test('fail closed: missing configuration, duplicate credentials and invalid project access', async t => {
  const f = fixture(t);
  await f.error(401, 'unauthorized', randomBytes(32).toString('hex'), 'claim', { requestId: 'a' });
  await f.error(403, 'project_forbidden', 'other', 'claim', { requestId: 'a' });
  await f.error(403, 'owner_required', 'maker', 'status');
  await f.error(403, 'owner_required', 'maker', 'create', {});
  await f.error(403, 'browser_origin_not_allowed', 'owner', 'status', {}, 'alpha', { origin: 'https://example.com' });
  const no = fixture(t, { config: () => undefined });
  await no.error(503, 'auth_unconfigured', 'owner', 'status');
  const duplicate = JSON.parse(config);
  duplicate[1].digest = duplicate[0].digest;
  const bad = fixture(t, { config: () => JSON.stringify(duplicate) });
  await bad.error(503, 'auth_unconfigured', 'owner', 'status');
});

test('strict inputs, idempotent creation and scoped fallback', async t => {
  const f = fixture(t);
  const created = await f.create();
  assert.deepEqual(await f.create(), created);
  await f.error(409, 'task_id_conflict', 'owner', 'create', {
    id: 'task-a', kind: 'work', reference: REF, primary: 'backup',
  });
  await f.error(400, 'invalid_fields', 'owner', 'create', { secret: 'not permitted' });
  await f.error(400, 'assignee_not_qualified', 'owner', 'create', { id: 'task-b', kind: 'work', reference: REF, primary: 'other' });
  assert.deepEqual(await f.claim('backup'), { task: null });
  f.advance(60_000);
  const r = await f.claim('backup');
  assert.equal(r.task.id, 'task-a');
  assert.equal(r.task.holder, 'backup');
  assert.equal((await f.claim('maker')).task, null);
  assert.equal((await f.claim('backup')).lease, r.lease);
  await f.error(409, 'active_lease', 'backup', 'claim', { requestId: 'request-b' });
  const status = await f.ok('owner', 'status');
  assert.equal(status.tasks[0].state, 'claimed');
  assert.equal(JSON.stringify(status).includes(r.lease), false);
  assert.equal(typeof status.contacts.backup, 'number');
});

test('two simultaneous claim requests give exactly one lease', async t => {
  const f = fixture(t);
  await f.create({ fallbackSeconds: 0 });
  const results = await Promise.all([f.claim('maker'), f.claim('backup')]);
  assert.equal(results.filter(r => r.task).length, 1);
});

test('receipt, start, heartbeat and completion cannot be bypassed', async t => {
  const f = fixture(t);
  await f.create();
  const r = await f.claim('maker');
  await f.error(409, 'lease_or_state_conflict', 'maker', 'start', f.lease(r));
  await f.error(409, 'lease_or_state_conflict', 'backup', 'ack', f.lease(r));
  await f.error(409, 'lease_or_state_conflict', 'maker', 'complete', { ...f.lease(r), reference: REF, head: HEAD });
  await f.start('maker', r);
  f.advance(500_000);
  const refreshed = await f.ok('maker', 'heartbeat', f.lease(r));
  assert.ok(refreshed.expiresAt > r.expiresAt);
  f.advance(500_000);
  assert.equal((await f.complete('maker', r)).state, 'done');
  await f.error(409, 'stale_claim_receipt', 'maker', 'claim', { requestId: 'request-a' });
  const s = await f.ok('owner', 'status');
  assert.deepEqual(s.events.map(e => e.action), ['created', 'claimed', 'received', 'started', 'completed']);
});

test('unstarted expiration can reassign; started expiration requires owner stop confirmation', async t => {
  const f = fixture(t);
  await f.create();
  const first = await f.claim('maker');
  f.advance(600_001);
  const second = await f.claim('backup');
  assert.notEqual(second.lease, first.lease);
  await f.error(409, 'lease_or_state_conflict', 'maker', 'ack', f.lease(first));
  await f.start('backup', second);
  f.advance(600_001);
  assert.deepEqual(await f.claim('maker', 'request-b'), { task: null });
  assert.equal((await f.ok('owner', 'status')).tasks[0].state, 'handoff');
  await f.create({ id: 'independent' });
  assert.equal((await f.claim('maker', 'request-c')).task.id, 'independent');
  await f.error(403, 'owner_required', 'maker', 'recover', { taskId: 'task-a', checkpoint: REF, next: 'maker' });
  const recovered = await f.ok('owner', 'recover', { taskId: 'task-a', checkpoint: REF, next: 'maker' });
  assert.equal(recovered.state, 'queued');
  await f.error(409, 'lease_or_state_conflict', 'backup', 'complete', { ...f.lease(second), reference: REF, head: HEAD });
});

test('dependencies, exact head, independent reviewers, owner-only approval', async t => {
  const f = fixture(t);
  await f.create();
  await f.create({ id: 'dependent', primary: 'backup', fallback: [], dependencies: ['task-a'] });
  assert.equal((await f.claim('backup')).task, null);
  const r = await f.claim('maker');
  await f.start('maker', r);
  await f.complete('maker', r);
  await f.error(400, 'independent_reviewer_required', 'owner', 'create', {
    id: 'review-bad', kind: 'review', primary: 'maker', reference: REF, dependencies: ['task-a'], expectedHead: HEAD,
  });
  const review = { id: 'review', kind: 'review', primary: 'reviewer', reference: REF, dependencies: ['task-a'], expectedHead: HEAD };
  await f.ok('owner', 'create', review);
  const approval = { id: 'approval', kind: 'approval', primary: 'owner', reference: REF, dependencies: ['review'], expectedHead: HEAD };
  await f.error(409, 'evidence_dependency_required', 'owner', 'create', approval);
  const rr = await f.claim('reviewer');
  await f.start('reviewer', rr);
  await f.error(409, 'head_mismatch', 'reviewer', 'complete', { ...f.lease(rr), reference: REF, head: OTHER, verdict: 'pass' });
  await f.complete('reviewer', rr, { verdict: 'pass' });
  await f.ok('owner', 'create', approval);
  const ar = await f.claim('owner');
  await f.start('owner', ar);
  await f.complete('owner', ar, { verdict: 'approved' });
  assert.equal((await f.claim('backup')).task.id, 'dependent');
});

test('failed review does not authorize approval or dependent task', async t => {
  const f = fixture(t);
  await f.create();
  const r = await f.claim('maker'); await f.start('maker', r); await f.complete('maker', r);
  await f.ok('owner', 'create', { id: 'review', kind: 'review', primary: 'reviewer', reference: REF, dependencies: ['task-a'], expectedHead: HEAD });
  const rr = await f.claim('reviewer'); await f.start('reviewer', rr); await f.complete('reviewer', rr, { verdict: 'fail' });
  await f.create({ id: 'blocked', dependencies: ['review'] });
  assert.equal((await f.claim('maker', 'request-b')).task, null);
  await f.error(409, 'evidence_dependency_required', 'owner', 'create', { id: 'approval', kind: 'approval', primary: 'owner', reference: REF, dependencies: ['review'], expectedHead: HEAD });
});

test('started contributor remains in history after handoff; cannot review later', async t => {
  const f = fixture(t);
  await f.create();
  const r = await f.claim('maker'); await f.start('maker', r);
  await f.ok('maker', 'release', { ...f.lease(r), checkpoint: REF });
  await f.ok('owner', 'recover', { taskId: 'task-a', checkpoint: REF, next: 'backup' });
  const br = await f.claim('backup'); await f.start('backup', br); await f.complete('backup', br);
  await f.error(400, 'independent_reviewer_required', 'owner', 'create', {
    id: 'review', kind: 'review', primary: 'maker', reference: REF, dependencies: ['task-a'], expectedHead: HEAD,
  });
});

test('real SQLite survives restart; projects remain isolated', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'team-relay-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const f = fixture(t, { path: join(dir, 'data.sqlite') });
  await f.create();
  const r = await f.claim('maker');
  f.restart();
  assert.equal((await f.claim('maker')).lease, r.lease);
  assert.equal((await f.ok('owner', 'status', {}, 'beta')).tasks.length, 0);
  await f.ok('owner', 'create', { id: 'task-a', kind: 'work', primary: 'other', reference: REF }, 'beta');
  assert.equal((await f.ok('owner', 'status', {}, 'alpha')).tasks[0].holder, 'maker');
});

test('actual loopback HTTP, body limit and query credential rejection', async t => {
  const f = fixture(t);
  const server = listenLocal(f.store, 0);
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/v1/projects/alpha/status';
  const init = { method: 'POST', headers: { authorization: 'Bearer ' + tokens.owner, 'content-type': 'application/json' }, body: '{}' };
  const response = await fetch(url, init); assert.equal(response.status, 200);
  assert.equal((await response.json()).result.project, 'alpha');
  assert.equal((await fetch(url, { ...init, body: JSON.stringify({ big: 'x'.repeat(9000) }) })).status, 413);
  assert.equal((await fetch(url + '?token=unused', init)).status, 404);
});

test('unstarted repeated loss stops at bounded attempt count', async t => {
  const f = fixture(t);
  await f.create({ fallbackSeconds: 0 });
  for (let i = 0; i < 5; i++) {
    assert.ok((await f.claim('maker', 'attempt-' + i)).task);
    f.advance(600_001);
  }
  assert.equal((await f.claim('backup')).task, null);
  assert.equal((await f.ok('owner', 'status')).tasks[0].state, 'attention');
});

const archiveInput=(preview,batchId='batch-a')=>({
  batchId,taskIds:preview.taskIds,expectedRevision:preview.revision,completionSequences:preview.completionSequences,confirm:'archive_completed',
});
test('archive moves complete evidence atomically, refuses reuse, and permits independent progress during preview',async t=>{
  const f=fixture(t);
  await f.create();
  const r=await f.claim('maker');await f.start('maker',r);
  await f.error(409,'archive_requires_completed_tasks','owner','archivepreview',{taskIds:['task-a']});
  await f.error(403,'owner_required','maker','snapshot');
  await f.error(403,'owner_required','maker','archivelist');
  const snapshot=await f.ok('owner','snapshot');
  assert.equal(JSON.stringify(snapshot).includes(r.lease),false);
  assert.equal(snapshot.tasks[0].state,'started');
  await f.complete('maker',r);
  const preview=await f.ok('owner','archivepreview',{taskIds:['task-a']});
  await f.create({id:'independent'});
  const input=archiveInput(preview);
  await f.error(409,'archive_preview_stale','owner','archivecommit',{...input,completionSequences:[99999]});
  await f.error(400,'archive_confirmation_required','owner','archivecommit',{...input,confirm:'no'});
  const archived=await f.ok('owner','archivecommit',input);
  assert.deepEqual(await f.ok('owner','archivecommit',input),archived);
  assert.equal(archived.taskCount,1);
  const result=await f.ok('owner','archiveget',{batchId:'batch-a'});
  assert.equal(result.tasks[0].state,'done');
  assert.equal(result.events.length,5);
  assert.equal(result.receipts.length,1);
  assert.equal(JSON.stringify(result).includes(r.lease),false);
  assert.equal((await f.ok('owner','status')).tasks[0].id,'independent');
  await f.error(409,'archived_task_id','owner','create',{id:'task-a',kind:'work',reference:REF,primary:'maker'});
  await f.error(409,'archived_claim_receipt','maker','claim',{requestId:'request-a'});
  await f.error(409,'archived_dependency','owner','create',{id:'new-task',kind:'work',reference:REF,primary:'maker',dependencies:['task-a']});
  const next=await f.claim('maker','request-b');
  assert.equal(next.task.id,'independent');
  const latest=await f.ok('owner','status');
  assert.ok(Math.min(...latest.events.map(e=>e.sequence))>Math.max(...result.events.map(e=>e.sequence)));
});

test('archive rechecks dependencies added after preview; retained completed dependencies are protected',async t=>{
  const f=fixture(t);
  await f.create();const r=await f.claim('maker');await f.start('maker',r);await f.complete('maker',r);
  const preview=await f.ok('owner','archivepreview',{taskIds:['task-a']});
  await f.create({id:'dependent',dependencies:['task-a']});
  await f.error(409,'archive_dependency_in_use','owner','archivecommit',archiveInput(preview));
  const dep=await f.claim('maker','request-b');await f.start('maker',dep);await f.complete('maker',dep);
  await f.error(409,'archive_dependency_in_use','owner','archivepreview',{taskIds:['task-a']});
  const both=await f.ok('owner','archivepreview',{taskIds:['task-a','dependent']});
  const a=await f.ok('owner','archivecommit',archiveInput(both));
  assert.equal(a.taskCount,2);
  await f.error(409,'archive_batch_conflict','owner','archivecommit',{...archiveInput(both),expectedRevision:both.revision-1});
  assert.equal((await f.ok('owner','status')).tasks.length,0);
});

test('archive survives database restart; project isolation and concurrent replay are safe',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'relay-archive-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const f=fixture(t,{path:join(dir,'relay.sqlite')});
  await f.create();const r=await f.claim('maker');await f.start('maker',r);await f.complete('maker',r);
  const input=archiveInput(await f.ok('owner','archivepreview',{taskIds:['task-a']}));
  const results=await Promise.all([f.ok('owner','archivecommit',input),f.ok('owner','archivecommit',input)]);
  assert.deepEqual(results[0],results[1]);
  f.restart();
  assert.equal((await f.ok('owner','archivelist')).batches.length,1);
  assert.equal((await f.ok('owner','archiveget',{batchId:'batch-a'})).tasks[0].result.head,HEAD);
  await f.error(404,'archive_not_found','owner','archiveget',{batchId:'batch-a'},'beta');
  await f.error(403,'project_forbidden','other','archiveget',{batchId:'batch-a'});
  const b=await f.ok('owner','create',{id:'task-a',kind:'work',reference:REF,primary:'other'},'beta');
  assert.equal(b.id,'task-a');
});

test('archive transaction rolls back evidence and IDs if archive storage errors mid-insert',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const dir=await mkdtemp(join(tmpdir(),'relay-archive-rollback-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'relay.sqlite'),f=fixture(t,{path});
  await f.create();const r=await f.claim('maker');await f.start('maker',r);await f.complete('maker',r);
  const db=new DatabaseSync(path);
  db.exec("CREATE TRIGGER fail_archive BEFORE INSERT ON relay_archive_receipt BEGIN SELECT RAISE(ABORT,'synthetic storage failure'); END");
  const input=archiveInput(await f.ok('owner','archivepreview',{taskIds:['task-a']}));
  await f.error(503,'service_unavailable','owner','archivecommit',input);
  assert.equal((await f.ok('owner','archivelist')).batches.length,0);
  assert.equal((await f.ok('owner','status')).tasks.length,1);
  db.exec('DROP TRIGGER fail_archive');db.close();
  assert.equal((await f.ok('owner','archivecommit',input)).taskCount,1);
});

test('archive frees a full audit without discarding evidence, read-only snapshot works at capacity',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const dir=await mkdtemp(join(tmpdir(),'relay-full-audit-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'relay.sqlite'),f=fixture(t,{path});
  await f.create();const r=await f.claim('maker');await f.start('maker',r);await f.complete('maker',r);
  const db=new DatabaseSync(path);
  const state=JSON.parse(db.prepare('SELECT body FROM queue_state WHERE project=?').get('alpha').body);
  while(state.events.length<5000) state.events.push({sequence:state.nextSequence++,taskId:'task-a',actor:'system',action:'synthetic_fixture',at:state.clock});
  db.prepare('UPDATE queue_state SET body=? WHERE project=?').run(JSON.stringify(state),'alpha');db.close();
  await f.error(507,'audit_capacity','owner','create',{id:'next-job',kind:'work',reference:REF,primary:'maker'});
  const s=await f.ok('owner','snapshot');assert.equal(s.events.length,5000);
  const preview=await f.ok('owner','archivepreview',{taskIds:['task-a']});
  const a=await f.ok('owner','archivecommit',archiveInput(preview));assert.equal(a.eventCount,5000);
  await f.create({id:'next-job'});
  assert.equal((await f.ok('owner','status')).events[0].sequence,5001);
  assert.equal((await f.ok('owner','archiveget',{batchId:'batch-a'})).events.length,5000);
});

test('hard lease ceiling prevents endless renewal and does not repeat a started task',async t=>{
  const f=fixture(t);await f.create({fallbackSeconds:0});
  const r=await f.claim('maker');await f.start('maker',r);
  const deadline=r.task.leaseDeadline;
  for(let i=0;i<26;i++){
    f.advance(9*60*1000);
    const ping=await f.ok('maker','heartbeat',f.lease(r));
    assert.ok(ping.expiresAt<=deadline);
  }
  f.advance(6*60*1000);
  await f.error(409,'lease_or_state_conflict','maker','heartbeat',f.lease(r));
  assert.equal((await f.claim('backup')).task,null);
  assert.equal((await f.ok('owner','status')).tasks[0].state,'handoff');
  await f.create({id:'independent',primary:'backup',fallback:[]});
  assert.equal((await f.claim('backup','request-b')).task.id,'independent');
});

test('v1 queue migrates without dropping a running lease or reusing its event sequence',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const dir=await mkdtemp(join(tmpdir(),'relay-v1-migration-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'relay.sqlite'),f=fixture(t,{path});
  await f.create();const r=await f.claim('maker');await f.start('maker',r);
  const db=new DatabaseSync(path);
  const state=JSON.parse(db.prepare('SELECT body FROM queue_state WHERE project=?').get('alpha').body);
  state.version=1;delete state.revision;delete state.nextSequence;delete state.tasks[0].leaseDeadline;
  db.prepare('UPDATE queue_state SET body=? WHERE project=?').run(JSON.stringify(state),'alpha');
  const ping=await f.ok('maker','heartbeat',f.lease(r));
  assert.equal(ping.task.leaseDeadline,r.task.leaseDeadline);
  await f.complete('maker',r);
  const updated=JSON.parse(db.prepare('SELECT body FROM queue_state WHERE project=?').get('alpha').body);
  assert.equal(updated.version,2);
  assert.equal(updated.events.at(-1).sequence,5);db.close();
});

test('scope narrowed after claim denies re-fetching the lease or updating it',async t=>{
  let current=config;
  const f=fixture(t,{config:()=>current});await f.create();const r=await f.claim('maker');
  const parsed=JSON.parse(current);parsed.find(x=>x.id==='maker').projects.alpha=['review'];current=JSON.stringify(parsed);
  await f.error(403,'scope_required','maker','claim',{requestId:'request-a'});
  await f.error(403,'scope_required','maker','ack',f.lease(r));
});
