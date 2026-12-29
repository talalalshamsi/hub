import { QueueError, emptyState, execute, upgradeState } from './queue.mjs';
import { ARCHIVE_ACTIONS, archiveOperation, checkedJson } from './archive.mjs';
// Backend must provide a synchronous atomic read/modify/write transaction.
export function transact(backend, project, actor, action, input, principals, now = Date.now()) {
  return backend.transaction(() => {
    const raw = backend.read();
    const state = upgradeState(raw === undefined ? emptyState() : JSON.parse(raw));
    let result, changed;
    if (ARCHIVE_ACTIONS.has(action)) {
      ({ result, changed } = archiveOperation(state, backend, actor, project, action, input, now));
    } else {
      result = execute(state, actor, project, action, input, now, principals, backend);
      changed = true;
    }
    if (changed) {
      if (state.revision >= Number.MAX_SAFE_INTEGER - 1) throw new QueueError(507,'revision_capacity');
      state.revision++;
      backend.write(checkedJson(state));
    }
    return structuredClone(result);
  });
}
