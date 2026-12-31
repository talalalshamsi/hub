// Synthetic staging-only smoke. No provider or production access; never print tokens or leases.
import { createHash, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const PROJECT = 'relay-qa';
const OTHER = 'relay-qa-other';
const REF = 'example/project#1';
const ACTORS = ['owner', 'maker', 'backup', 'reviewer', 'other'];
const HEAD = 'a'.repeat(40);
export const REQUEST_BUDGET = 48;
const ensure = (test, label) => { if (!test) throw new Error('Synthetic staging QA failed: ' + label); };

export function validateStagingOrigin(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error('Invalid staging origin'); }
  ensure(url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    url.pathname === '/' && !url.search && !url.hash &&
    /^talal-hub-relay-staging\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev$/.test(url.hostname), 'only the isolated staging workers.dev origin is permitted');
  return url.origin;
}
export function validateTokens(input) {
  ensure(input && typeof input === 'object' && !Array.isArray(input) &&
    Object.keys(input).length === ACTORS.length &&
    ACTORS.every(a => Object.hasOwn(input, a) && typeof input[a] === 'string' && /^[a-f0-9]{64}$/.test(input[a])) &&
    new Set(ACTORS.map(a => input[a])).size === ACTORS.length, 'five distinct synthetic QA credentials required');
  return Object.fromEntries(ACTORS.map(a => [a, input[a]]));
}
// Only for disposable local tests; no files or stdout. For an authorized cloud
// smoke the operator provisions fixture digests securely and provides tokens privately.
export function newFixture() {
  const tokens = Object.fromEntries(ACTORS.map(a => [a, randomBytes(32).toString('hex')]));
  const principals = [
    {id:'owner',role:'owner',projects:{[PROJECT]:['approval'],[OTHER]:['approval']}},
    {id:'maker',role:'agent',projects:{[PROJECT]:['work','review']}},
    {id:'backup',role:'agent',projects:{[PROJECT]:['work']}},
    {id:'reviewer',role:'agent',projects:{[PROJECT]:['review']}},
    {id:'other',role:'agent',projects:{[OTHER]:['work']}},
  ];
  const config = JSON.stringify(principals.map(p => ({...p, digest:createHash('sha256').update(tokens[p.id]).digest('hex')})));
  return { tokens, config };
}

// request(path, init) is injected by tests, or by the restricted CLI below.
// The scenario is deliberately serial except for the one competing claim.
export async function runStagingSmoke({ request, tokens: supplied }) {
  const tokens = validateTokens(supplied);
  ensure(typeof request === 'function', 'request transport required');
  let calls = 0, checks = 0;
  const deadline = Date.now() + 180000;
  const check = (condition, label) => { ensure(condition, label); checks++; };
  const uid = 'qa-' + randomBytes(6).toString('hex');
  const task = uid + '-work', review = uid + '-review', approval = uid + '-approve', independent = uid + '-independent';
  const batchId = uid + '-archive';
  const lease = r => {
    ensure(r?.task?.id && typeof r.lease === 'string' && r.lease.length > 0, 'valid claim receipt');
    return {taskId:r.task.id, lease:r.lease};
  };
  async function call(actor, action, input = {}, project = PROJECT, expected = 200, code = null) {
    if (Date.now() >= deadline) throw new Error('Synthetic QA stopped at time budget');
    if (++calls > REQUEST_BUDGET) throw new Error('Synthetic QA stopped at request budget');
    const token = actor === 'invalid' ? randomBytes(32).toString('hex') : tokens[actor];
    let response, value;
    try {
      response = await request('/v1/projects/' + project + '/' + action, {
        method:'POST', redirect:'error', signal:AbortSignal.timeout(10000),
        headers:{authorization:'Bearer ' + token,'content-type':'application/json'},body:JSON.stringify(input),
      });
      value = await response.json();
    } catch { throw new Error('Synthetic staging transport failed: ' + action); }
    // Never emit response body, auth or lease even when failing.
    check(response.status === expected && value?.ok === (expected === 200) &&
      (code === null || value.error === code), action + ' returned unexpected status/code');
    return value.result;
  }
  const ok = (a,b,c,d) => call(a,b,c,d);
  const denied = (status,code,a,b,c,d) => call(a,b,c,d,status,code);
  const begin = async (a,r,p) => { await ok(a,'ack',lease(r),p); await ok(a,'start',lease(r),p); };
  const claim = (a,k,p) => ok(a,'claim',{requestId:uid+'-'+k},p);
  const complete = (a,r,p,extra={}) => ok(a,'complete',{...lease(r),head:HEAD,reference:REF,...extra},p);
  const spec = (id,primary,fallback=[]) => ({id,kind:'work',reference:REF,primary,fallback,fallbackSeconds:0});
  // Preflight, read-only: if staging guard or empty synthetic namespace checks fail,
  // stop before creating tasks. Do not clear pre-existing records.
  await denied(404,'staging_project_only','owner','status',{},'not-a-qa-project');
  await denied(401,'unauthorized','invalid','status');
  await denied(403,'project_forbidden','other','claim',{requestId:uid+'-denied'});
  await denied(403,'owner_required','maker','status');
  // Snapshot bypasses expiry and state writes; status would write even on a
  // namespace with old leases. Check both snapshots before any create.
  const initial = await ok('owner','snapshot');
  const initialOther = await ok('owner','snapshot',{},OTHER);
  const empty = s => ['tasks','events','receipts','archives'].every(k=>Array.isArray(s[k])&&s[k].length===0) &&
    s.contacts && typeof s.contacts==='object' && Object.keys(s.contacts).length===0;
  check(empty(initial) && empty(initialOther), 'clean isolated QA namespaces required; no existing evidence overwritten');

  await ok('owner','create',spec(task,'maker',['backup']));
  const contenders = await Promise.all(['maker','backup'].map(async a => ({a,r:await claim(a,'race-'+a)})));
  const wins = contenders.filter(x => x.r.task);
  check(wins.length === 1 && wins[0].r.task.id === task, 'one claim wins');
  const {a:holder,r:first} = wins[0];
  const next = holder === 'maker' ? 'backup' : 'maker';
  check((await claim(holder,'race-'+holder)).lease === first.lease, 'claim receipt idempotency');
  await denied(409,'lease_or_state_conflict',holder,'start',lease(first));
  await begin(holder,first);
  await ok(holder,'heartbeat',lease(first));
  check((await ok(holder,'release',{...lease(first),checkpoint:REF})).state === 'handoff', 'started release requires handoff');
  check((await claim(next,'before-recovery')).task === null, 'no duplicate work after handoff');

  // A separate project progresses without the blocked task.
  await ok('owner','create',spec(independent,'other'),OTHER);
  const ir = await claim('other','independent',OTHER);
  await begin('other',ir,OTHER);
  check((await complete('other',ir,OTHER)).state === 'done', 'other project completes independently');
  await ok('owner','recover',{taskId:task,checkpoint:REF,next});
  const second = await claim(next,'recovered');
  check(second.task.id === task && second.lease !== first.lease, 'explicit handoff grants a new receipt');
  await begin(next,second);
  check((await complete(next,second)).state === 'done', 'recovered task complete');
  await denied(409,'stale_claim_receipt',holder,'claim',{requestId:uid+'-race-'+holder});

  await ok('owner','create',{id:review,kind:'review',reference:REF,primary:'reviewer',dependencies:[task],expectedHead:HEAD});
  const rr = await claim('reviewer','review');
  await begin('reviewer',rr);
  await denied(409,'head_mismatch','reviewer','complete',{...lease(rr),reference:REF,head:'b'.repeat(40),verdict:'pass'});
  await complete('reviewer',rr,PROJECT,{verdict:'pass'});
  await ok('owner','create',{id:approval,kind:'approval',reference:REF,primary:'owner',dependencies:[review],expectedHead:HEAD});
  const ar = await claim('owner','approval');
  await begin('owner',ar);
  await complete('owner',ar,PROJECT,{verdict:'approved'});
  const status = await ok('owner','status');
  check(status.tasks.length === 3 && status.tasks.every(t => t.state === 'done' && !Object.hasOwn(t,'lease')) &&
    !JSON.stringify(status).includes(first.lease) && !JSON.stringify(status).includes(second.lease), 'redacted owner evidence and all three tasks completed');
  const pv = await ok('owner','archivepreview',{taskIds:[task,review,approval]});
  const input = {batchId,taskIds:pv.taskIds,expectedRevision:pv.revision,completionSequences:pv.completionSequences,confirm:'archive_completed'};
  check((await ok('owner','archivecommit',input)).taskCount === 3, 'archive records complete dependency chain');
  const archived = await ok('owner','archiveget',{batchId});
  check(archived.tasks.length === 3 && archived.tasks.every(t=>t.result.head===HEAD) &&
    !JSON.stringify(archived).includes(first.lease) && !JSON.stringify(archived).includes(second.lease), 'archive evidence redacted');
  await denied(404,'archive_not_found','owner','archiveget',{batchId},OTHER);
  await denied(409,'archived_claim_receipt',holder,'claim',{requestId:uid+'-race-'+holder});
  check((await ok('owner','status')).tasks.length === 0, 'archived tasks no longer active');
  return {ok:true, calls, checks, syntheticProjects:2, completedTasks:4, archivedTasks:3, mode:'synthetic-only'};
}

async function main() {
  ensure(process.argv.length === 2, 'no command-line credentials or arguments');
  ensure(process.env.TEAM_RELAY_QA_CONFIRM === 'run-synthetic-only', 'explicit synthetic QA confirmation required');
  const origin = validateStagingOrigin(process.env.TEAM_RELAY_QA_ORIGIN);
  let tokens;
  try { tokens = JSON.parse(process.env.TEAM_RELAY_QA_TOKENS ?? ''); } catch { throw new Error('Synthetic credentials not configured'); }
  const report = await runStagingSmoke({tokens,request:(path,init)=>fetch(new URL(path,origin),init)});
  console.log(JSON.stringify(report)); // Deliberately contains no credentials, payload or project records.
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    const message = String(error?.message ?? '');
    // Never print arbitrary exception strings originating in a dependency or a response.
    const safe = /^(Synthetic staging QA failed: |Synthetic staging transport failed: |Synthetic QA stopped at |Invalid staging origin$|Synthetic credentials not configured$)/.test(message);
    console.error(safe ? message : 'Synthetic staging QA failed unexpectedly'); process.exitCode=1;
  });
}
