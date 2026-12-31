/* Owner-only, atomic archive. Evidence is moved, never erased. No live import. */
import { QueueError, ID, fields, safeTask } from './queue.mjs';

const fail = (status, code) => { throw new QueueError(status, code); };
const validId = value => {
  if (typeof value !== 'string' || !ID.test(value)) fail(400, 'invalid_id');
  return value;
};
export const ARCHIVE_ACTIONS = new Set(['archivepreview','archivecommit','archivelist','archiveget','snapshot']);
const MAX_BATCHES = 100;
const MAX_TASKS_PER_BATCH = 100;
export const MAX_STATE_BYTES = 1_000_000;
export function checkedJson(data) {
  const raw = JSON.stringify(data);
  if (new TextEncoder().encode(raw).length > MAX_STATE_BYTES) fail(507, 'storage_capacity');
  return raw;
}
const noLease = ({ lease, ...receipt }) => receipt;
function ids(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_TASKS_PER_BATCH ||
      new Set(value).size !== value.length) fail(400, 'invalid_archive_task_ids');
  return value.map(validId).sort();
}
function selection(s, taskIds) {
  const selected = new Set(taskIds);
  const tasks = s.tasks.filter(t => selected.has(t.id));
  if (tasks.length !== selected.size) fail(404, 'archive_task_not_found');
  if (tasks.some(t => t.state !== 'done' || t.lease || !t.result)) fail(409, 'archive_requires_completed_tasks');
  // A retained record cannot lose its dependency, even if it is already completed.
  if (s.tasks.some(t => !selected.has(t.id) && t.dependencies.some(d => selected.has(d))))
    fail(409, 'archive_dependency_in_use');
  return {
    tasks: tasks.map(safeTask),
    events: s.events.filter(e => selected.has(e.taskId)),
    receipts: s.receipts.filter(r => selected.has(r.taskId)).map(noLease),
  };
}
function completionSequences(selected, taskIds) {
  return taskIds.map(id => {
    const matches = selected.events.filter(e => e.taskId === id && e.action === 'completed');
    if (matches.length !== 1 || !Number.isSafeInteger(matches[0].sequence)) fail(503,'archive_completion_evidence_missing');
    return matches[0].sequence;
  });
}
const summary = batch => ({
  batchId: batch.batchId, project: batch.project, archivedAt: batch.archivedAt,
  archivedBy: batch.archivedBy, sourceRevision: batch.sourceRevision,
  taskIds: batch.taskIds, completionSequences: batch.completionSequences, taskCount: batch.tasks.length,
  eventCount: batch.events.length, receiptCount: batch.receipts.length,
});
export function archiveOperation(s, backend, actor, project, action, input, now) {
  if (actor.role !== 'owner') fail(403, 'owner_required');
  if (action === 'archivelist') {
    fields(input, []); return { result: { project, batches: backend.listArchives() }, changed: false };
  }
  if (action === 'archiveget') {
    fields(input, ['batchId']); const batch = backend.getArchive(validId(input.batchId));
    if (!batch) fail(404, 'archive_not_found');
    return { result: batch, changed: false };
  }
  if (action === 'snapshot') {
    fields(input, []);
    // Snapshot intentionally bypasses expiry and writes: available even if active state is at capacity.
    // It is evidence for reconciliation only; never a restorable live lease or approval authority.
    return { result: {
      format:'team-relay-recovery-v1', project, capturedAt:Math.max(s.clock,now), revision:s.revision,
      lastEventSequence:s.nextSequence-1, tasks:s.tasks.map(safeTask), events:s.events,
      receipts:s.receipts.map(noLease), contacts:s.contacts, archives:backend.listArchives(),
    }, changed:false };
  }
  if (action === 'archivepreview') {
    fields(input,['taskIds']);
    const taskIds=ids(input.taskIds), selected=selection(s,taskIds);
    if (backend.listArchives().length >= MAX_BATCHES) fail(507,'archive_capacity');
    return { result:{project, revision:s.revision,taskIds,taskCount:selected.tasks.length,
      eventCount:selected.events.length,receiptCount:selected.receipts.length,completionSequences:completionSequences(selected,taskIds)},changed:false };
  }
  if (action === 'archivecommit') {
    fields(input,['batchId','taskIds','expectedRevision','completionSequences','confirm']);
    const batchId=validId(input.batchId),taskIds=ids(input.taskIds);
    if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 ||
        (!Array.isArray(input.completionSequences) || input.completionSequences.length !== taskIds.length ||
        input.completionSequences.some(n=>!Number.isSafeInteger(n)||n<1)) || input.confirm !== 'archive_completed') fail(400,'archive_confirmation_required');
    const existing = backend.getArchive(batchId);
    if(existing) {
      if(existing.previewRevision!==input.expectedRevision ||
         JSON.stringify(existing.taskIds)!==JSON.stringify(taskIds) ||
         JSON.stringify(existing.completionSequences)!==JSON.stringify(input.completionSequences)) fail(409,'archive_batch_conflict');
      return {result:summary(existing),changed:false};
    }
    if(s.revision < input.expectedRevision) fail(409,'archive_preview_stale');
    if(backend.listArchives().length >= MAX_BATCHES) fail(507,'archive_capacity');
    const selected=selection(s,taskIds),set=new Set(taskIds);
    const sequences=completionSequences(selected,taskIds);
    // Unrelated work, contacts and heartbeats may advance the project revision.
    // The immutable completion evidence must match, and dependencies are rechecked now.
    if(JSON.stringify(sequences)!==JSON.stringify(input.completionSequences)) fail(409,'archive_preview_stale');
    const batch={format:'team-relay-archive-v1',project,batchId,taskIds,
      archivedAt:Math.max(s.clock,now),archivedBy:actor.id,sourceRevision:s.revision,previewRevision:input.expectedRevision,completionSequences:sequences,...selected};
    // Insert immutable evidence and permanent ID tombstones BEFORE shrinking active state.
    // All writes use the very same database transaction; failures roll back everything.
    backend.insertArchive(batch,checkedJson(batch),summary(batch));
    s.tasks=s.tasks.filter(t=>!set.has(t.id));
    s.events=s.events.filter(e=>!set.has(e.taskId));
    s.receipts=s.receipts.filter(r=>!set.has(r.taskId));
    s.clock=Math.max(s.clock,now);
    return {result:summary(batch),changed:true};
  }
  fail(404,'unknown_action');
}
