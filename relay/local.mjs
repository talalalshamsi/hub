// Local development only; no external bind, no live provider credentials.
import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHandler } from './http.mjs';
import { transact } from './storage.mjs';
import { ARCHIVE_SCHEMA, archiveBackend } from './archive-sql.mjs';

export function openLocal(path, { config, clock = Date.now } = {}) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS queue_state(project TEXT PRIMARY KEY, body TEXT NOT NULL)');
  for (const sql of ARCHIVE_SCHEMA) db.exec(sql);
  const get = db.prepare('SELECT body FROM queue_state WHERE project=?');
  const put = db.prepare('INSERT INTO queue_state(project,body) VALUES(?,?) ON CONFLICT(project) DO UPDATE SET body=excluded.body');
  const handler = createHandler({
    config, compare: timingSafeEqual,
    run: (project, actor, action, input, principals) => transact({
      transaction: fn => {
        db.exec('BEGIN IMMEDIATE');
        try { const result = fn(); db.exec('COMMIT'); return result; }
        catch (e) { db.exec('ROLLBACK'); throw e; }
      },
      ...archiveBackend(project, (sql,...args)=>db.prepare(sql).all(...args), (sql,...args)=>db.prepare(sql).run(...args)),
      read: () => get.get(project)?.body,
      write: value => put.run(project, value),
    }, project, actor, action, input, principals, clock()),
  });
  return { handler, close: () => db.close() };
}
export function listenLocal(store, port = 8788) {
  const server = createServer(async (req, res) => {
    try {
      const init = { method: req.method, headers: req.headers };
      if (req.method !== 'GET' && req.method !== 'HEAD') { init.body = Readable.toWeb(req); init.duplex = 'half'; }
      const request = new Request(new URL(req.url, 'http://127.0.0.1'), init);
      const response = await store.handler(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch { res.writeHead(400, { 'cache-control': 'no-store' }); res.end(); }
  });
  server.listen(port, '127.0.0.1');
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.env.TEAM_RELAY_DB) throw new Error('Set TEAM_RELAY_DB to a private local path');
  const store = openLocal(process.env.TEAM_RELAY_DB, { config: () => process.env.TEAM_AUTH_JSON });
  const server = listenLocal(store);
  server.on('listening', () => console.log('Local relay listening on 127.0.0.1:8788'));
}
