// Cloudflare adapter: one SQLite-backed Durable Object per project.
// Provision TEAM_QUEUE binding, TeamQueue SQLite class, TEAM_AUTH_JSON secret only after approval.
import { DurableObject } from 'cloudflare:workers';
import { createHandler } from './http.mjs';
import { transact } from './storage.mjs';
import { QueueError } from './queue.mjs';
import { ARCHIVE_SCHEMA, archiveBackend } from './archive-sql.mjs';

export class TeamQueue extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    const sql = ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS queue_state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)');
    for (const statement of ARCHIVE_SCHEMA) sql.exec(statement);
    this.backend = {
      transaction: fn => ctx.storage.transactionSync(fn),
      read: () => sql.exec('SELECT body FROM queue_state WHERE id=1').toArray()[0]?.body,
      write: value => sql.exec('INSERT INTO queue_state(id,body) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body', value),
    };
  }
  async operate(project, actor, action, input, principals) {
    try { return { value: transact({ ...this.backend, ...archiveBackend(project,
      (statement,...args)=>this.ctx.storage.sql.exec(statement,...args).toArray(),
      (statement,...args)=>this.ctx.storage.sql.exec(statement,...args)) }, project, actor, action, input, principals) }; }
    catch (e) {
      if (e instanceof QueueError) return { error: e.code, status: e.status };
      throw e;
    }
  }
}
export default {
  fetch(request, env) {
    return createHandler({
      config: () => env.TEAM_AUTH_JSON,
      compare: (a, b) => crypto.subtle.timingSafeEqual(a, b),
      run: async (project, actor, action, input, principals) => {
        const result = await env.TEAM_QUEUE.getByName(project).operate(project, actor, action, input, principals);
        if (result.error) throw new QueueError(result.status, result.error);
        return result.value;
      },
    })(request);
  },
};
