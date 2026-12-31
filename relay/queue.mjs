/* Durable coordination engine. No provider calls or external writes. */
export class QueueError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const fail = (status, code) => { throw new QueueError(status, code); };
export const ID = /^[a-z][a-z0-9-]{0,63}$/;
const HEAD = /^[0-9a-f]{40}$/;
const REF = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+#\d{1,10}$/;
const kinds = ['work', 'review', 'approval'];
const LIMITS = { tasks: 300, receipts: 1500, events: 5000, attempts: 5, lease: 600000, hardLease: 14400000 };
export const emptyState = () => ({ version: 2, revision: 0, nextSequence: 1, tasks: [], events: [], receipts: [], contacts: {}, clock: 0 });
export function upgradeState(s) {
  if (s.version === 1) {
    // Old code must reject this state after migration, not accidentally replay archived IDs.
    s.version = 2; s.revision = 0; s.nextSequence = Math.max(0, ...s.events.map(e => e.sequence)) + 1;
    for (const t of s.tasks) if (t.lease) {
      const claim = s.events.findLast(e => e.taskId === t.id && e.action === 'claimed' && e.actor === t.holder);
      t.leaseDeadline = (claim?.at ?? s.clock - LIMITS.hardLease) + LIMITS.hardLease;
      t.expiresAt = Math.min(t.expiresAt, t.leaseDeadline);
    }
  }
  if (s.version !== 2 || !Number.isSafeInteger(s.revision) || s.revision < 0 || !Number.isSafeInteger(s.nextSequence) || s.nextSequence < 1) fail(503, 'storage_version');
  return s;
}
export const hasScope = (actor, project, kind) => Object.hasOwn(actor.projects, project) && actor.projects[project].includes(kind);
export function fields(input, allowed) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !allowed.includes(key))) fail(400, 'invalid_fields');
}
const id = value => { if (typeof value !== 'string' || !ID.test(value)) fail(400, 'invalid_id'); return value; };
const head = value => { if (typeof value !== 'string' || !HEAD.test(value)) fail(400, 'invalid_head'); return value; };
const ref = value => { if (typeof value !== 'string' || !REF.test(value) || value.length > 180) fail(400, 'invalid_reference'); return value; };
const int = (value, min, max) => { if (!Number.isInteger(value) || value < min || value > max) fail(400, 'invalid_integer'); return value; };
const ids = (value, max) => {
  if (!Array.isArray(value) || value.length > max || new Set(value).size !== value.length) fail(400, 'invalid_list');
  return value.map(id);
};
const byId = (s, value) => { const t = s.tasks.find(x => x.id === id(value)); if (!t) fail(404, 'task_not_found'); return t; };
const ownerOnly = actor => { if (actor.role !== 'owner') fail(403, 'owner_required'); };
function event(s, task, actor, action, now, details = {}) {
  if (s.events.length >= LIMITS.events) fail(507, 'audit_capacity');
  s.events.push({ sequence: s.nextSequence++, taskId: task.id, actor, action, at: now, ...details });
}
function clearLease(t) { delete t.lease; delete t.holder; delete t.expiresAt; delete t.leaseDeadline; }
function requeue(s, t, actor, now, reason) {
  clearLease(t);
  t.state = t.attempts >= LIMITS.attempts ? 'attention' : 'queued';
  event(s, t, actor, t.state, now, { reason });
}
function expire(s, now) {
  for (const t of s.tasks) {
    if (!t.lease || now < t.expiresAt) continue;
    if (t.state === 'started') {
      const holder = t.holder;
      clearLease(t);
      t.state = 'handoff';
      t.previousHolder = holder;
      event(s, t, 'system', 'handoff', now, { reason: 'started_lease_expired', holder });
    } else requeue(s, t, 'system', now, 'unstarted_lease_expired');
  }
}
function readyAt(s, t) {
  let at = t.queuedAt;
  for (const d of t.dependencies.map(x => byId(s, x))) {
    if (d.state !== 'done' || ['fail', 'rejected'].includes(d.result?.verdict)) return null;
    at = Math.max(at, d.finishedAt);
  }
  return at;
}
export function safeTask(t) {
  const { lease, ...safe } = t;
  return structuredClone(safe);
}
function receipt(s, t) { return { task: safeTask(t), lease: t.lease, expiresAt: t.expiresAt }; }
function owned(s, actor, input, now, states) {
  const t = byId(s, input.taskId);
  if (!t.lease || t.holder !== actor.id || t.lease !== input.lease || t.expiresAt <= now ||
      !states.includes(t.state)) fail(409, 'lease_or_state_conflict');
  return t;
}
function independent(s, t, actorId) {
  return t.kind !== 'review' || t.dependencies.every(d => !byId(s, d).contributors.includes(actorId));
}
export function execute(s, actor, project, action, input, at, principals, history) {
  if (s.version !== 2) fail(503, 'storage_version');
  const now = Math.max(s.clock, at);
  s.clock = now;
  expire(s, now);
  if (action === 'status') {
    ownerOnly(actor); fields(input, []);
    return { project, tasks: s.tasks.map(t => ({ ...safeTask(t), readyAt: readyAt(s, t) })), events: s.events,
      contacts: s.contacts, at: now };
  }
  s.contacts[actor.id] = now; // last authenticated successful operation, not presence
  if (action === 'create') {
    ownerOnly(actor);
    fields(input, ['id', 'kind', 'reference', 'primary', 'fallback', 'fallbackSeconds', 'dependencies', 'expectedHead', 'priority']);
    const taskId = id(input.id);
    const kind = input.kind;
    if (!kinds.includes(kind)) fail(400, 'invalid_kind');
    const dependencies = ids(input.dependencies ?? [], 10);
    const primary = id(input.primary);
    const fallback = ids(input.fallback ?? [], 5);
    const fallbackSeconds = int(input.fallbackSeconds ?? 600, 0, 86400);
    const priority = int(input.priority ?? 0, 0, 10);
    if (fallback.includes(primary)) fail(400, 'duplicate_assignee');
    const spec = { id: taskId, kind, reference: ref(input.reference), primary, fallback, fallbackSeconds, dependencies, priority };
    if (kind !== 'work') spec.expectedHead = head(input.expectedHead);
    else if (input.expectedHead !== undefined) fail(400, 'unexpected_head');
    const existing = s.tasks.find(t => t.id === taskId);
    if (existing) {
      if (JSON.stringify(existing.spec) !== JSON.stringify(spec)) fail(409, 'task_id_conflict');
      return safeTask(existing);
    }
    if (history.hasTask(taskId)) fail(409, 'archived_task_id');
    if (dependencies.some(d => history.hasTask(d))) fail(409, 'archived_dependency');
    if (s.tasks.length >= LIMITS.tasks) fail(507, 'task_capacity');
    const deps = dependencies.map(d => byId(s, d));
    for (const member of [primary, ...fallback]) {
      const candidate = principals.find(p => p.id === member);
      if (!candidate || !hasScope(candidate, project, kind) ||
          (kind === 'approval' ? candidate.role !== 'owner' : candidate.role !== 'agent')) fail(400, 'assignee_not_qualified');
    }
    if (kind === 'approval' && (primary !== actor.id || fallback.length)) fail(400, 'approval_owner_only');
    if (kind !== 'work') {
      const predecessor = kind === 'review' ? 'work' : 'review';
      if (!deps.length || deps.some(d => d.kind !== predecessor || d.state !== 'done' ||
          d.result?.head !== spec.expectedHead || (kind === 'approval' && d.result?.verdict !== 'pass'))) fail(409, 'evidence_dependency_required');
    }
    const t = { ...spec, spec, state: 'queued', attempts: 0, contributors: [], queuedAt: now };
    if ([primary, ...fallback].some(member => !independent(s, t, member))) fail(400, 'independent_reviewer_required');
    s.tasks.push(t);
    event(s, t, actor.id, 'created', now);
    return safeTask(t);
  }
  if (action === 'claim') {
    fields(input, ['requestId']);
    const requestId = id(input.requestId);
    const prior = s.receipts.find(r => r.actor === actor.id && r.requestId === requestId);
    if (history.hasReceipt(actor.id, requestId)) fail(409, 'archived_claim_receipt');
    if (prior) {
      const task = byId(s, prior.taskId);
      if (!hasScope(actor, project, task.kind) || (task.kind === 'approval') !== (actor.role === 'owner')) fail(403, 'scope_required');
      if (task.lease !== prior.lease || task.holder !== actor.id) fail(409, 'stale_claim_receipt');
      return receipt(s, task);
    }
    if (s.tasks.some(t => t.holder === actor.id && t.lease)) fail(409, 'active_lease');
    const candidates = s.tasks.filter(t => {
      if (t.state !== 'queued' || !hasScope(actor, project, t.kind) || !independent(s, t, actor.id)) return false;
      if ((t.kind === 'approval') !== (actor.role === 'owner')) return false;
      const ready = readyAt(s, t);
      return ready !== null && (t.primary === actor.id ||
        (t.fallback.includes(actor.id) && now >= ready + t.fallbackSeconds * 1000));
    }).sort((a, b) => b.priority - a.priority || a.queuedAt - b.queuedAt || a.id.localeCompare(b.id));
    const t = candidates[0];
    if (!t) return { task: null };
    if (s.receipts.length >= LIMITS.receipts) fail(507, 'receipt_capacity');
    t.attempts++;
    t.state = 'claimed'; t.holder = actor.id; t.lease = crypto.randomUUID(); t.leaseDeadline = now + LIMITS.hardLease; t.expiresAt = now + LIMITS.lease;
    s.receipts.push({ actor: actor.id, requestId, taskId: t.id, lease: t.lease });
    event(s, t, actor.id, 'claimed', now);
    return receipt(s, t);
  }
  if (action === 'recover') {
    ownerOnly(actor);
    fields(input, ['taskId', 'checkpoint', 'next']);
    const t = byId(s, input.taskId);
    if (!['handoff', 'attention'].includes(t.state)) fail(409, 'recovery_not_required');
    if (t.attempts >= LIMITS.attempts) fail(409, 'attempt_limit_create_followup');
    const next = id(input.next);
    const candidate = principals.find(p => p.id === next);
    if (![t.primary, ...t.fallback].includes(next) || !candidate || !hasScope(candidate, project, t.kind) ||
        !independent(s, t, next) || (t.kind === 'approval') !== (candidate.role === 'owner')) fail(400, 'assignee_not_qualified');
    const checkpoint = ref(input.checkpoint);
    t.primary = next; t.fallback = []; t.lastCheckpoint = checkpoint;
    t.queuedAt = now; t.state = 'queued';
    event(s, t, actor.id, 'owner_confirmed_stop_and_recovery', now, { checkpoint, next });
    return safeTask(t);
  }
  if (action === 'ack' || action === 'start' || action === 'heartbeat') {
    fields(input, ['taskId', 'lease']);
    const allowed = { ack: ['claimed', 'received'], start: ['received', 'started'], heartbeat: ['claimed', 'received', 'started'] };
    const t = owned(s, actor, input, now, allowed[action]);
    if (!hasScope(actor, project, t.kind) || (t.kind === 'approval') !== (actor.role === 'owner')) fail(403, 'scope_required');
    if (action === 'ack' && t.state === 'claimed') {
      t.state = 'received'; event(s, t, actor.id, 'received', now);
    }
    if (action === 'start' && t.state === 'received') {
      t.state = 'started';
      if (!t.contributors.includes(actor.id)) t.contributors.push(actor.id);
      event(s, t, actor.id, 'started', now);
    }
    t.expiresAt = Math.min(now + LIMITS.lease, t.leaseDeadline);
    return receipt(s, t);
  }
  if (action === 'release' || action === 'complete') {
    fields(input, action === 'release' ? ['taskId', 'lease', 'checkpoint'] : ['taskId', 'lease', 'reference', 'head', 'verdict']);
    const t = owned(s, actor, input, now, action === 'release' ? ['claimed', 'received', 'started'] : ['started']);
    if (!hasScope(actor, project, t.kind) || (t.kind === 'approval') !== (actor.role === 'owner')) fail(403, 'scope_required');
    if (action === 'release') {
      if (t.state === 'started') {
        t.lastCheckpoint = ref(input.checkpoint); t.state = 'handoff'; t.previousHolder = actor.id;
        clearLease(t); event(s, t, actor.id, 'stopped_handoff', now, { checkpoint: t.lastCheckpoint });
      } else requeue(s, t, actor.id, now, 'released_before_start');
      return safeTask(t);
    }
    const result = { reference: ref(input.reference), head: head(input.head) };
    if (t.kind !== 'work') {
      if (result.head !== t.expectedHead) fail(409, 'head_mismatch');
      const verdicts = t.kind === 'review' ? ['pass', 'fail'] : ['approved', 'rejected'];
      if (!verdicts.includes(input.verdict)) fail(400, 'invalid_verdict');
      result.verdict = input.verdict;
    } else if (input.verdict !== undefined) fail(400, 'unexpected_verdict');
    t.result = result; t.finishedAt = now; t.finishedBy = actor.id; t.state = 'done'; clearLease(t);
    event(s, t, actor.id, 'completed', now, { result });
    return safeTask(t);
  }
  fail(404, 'unknown_action');
}
