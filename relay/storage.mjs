import { QueueError, emptyState, execute } from './queue.mjs';
// Backend must provide a synchronous atomic read/modify/write transaction.
export function transact(backend, project, actor, action, input, principals, now = Date.now()) {
  return backend.transaction(() => {
    const raw = backend.read();
    const state = raw === undefined ? emptyState() : JSON.parse(raw);
    const result = execute(state, actor, project, action, input, now, principals);
    const serialized = JSON.stringify(state);
    if (new TextEncoder().encode(serialized).byteLength > 1_000_000) throw new QueueError(507, 'storage_capacity');
    backend.write(serialized);
    return structuredClone(result);
  });
}
