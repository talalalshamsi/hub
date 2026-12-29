import { QueueError, ID, fields } from './queue.mjs';
const TOKEN = /^[a-f0-9]{64}$/;
const SCOPES = ['work', 'review', 'approval'];
const ACTIONS = ['status', 'create', 'claim', 'ack', 'start', 'heartbeat', 'complete', 'release', 'recover', 'archivepreview', 'archivecommit', 'archivelist', 'archiveget', 'snapshot'];
const encoder = new TextEncoder();
const bytes = hex => Uint8Array.from(hex.match(/../g), b => parseInt(b, 16));
const deny = () => { throw new QueueError(503, 'auth_unconfigured'); };
export function parseConfig(raw) {
  let data;
  try { data = JSON.parse(raw); } catch { deny(); }
  if (!Array.isArray(data) || !data.length || data.length > 32) deny();
  const seenIds = new Set(), seenHashes = new Set();
  const principals = [];
  for (const p of data) {
    if (!p || typeof p !== 'object' || Object.keys(p).some(k => !['id', 'role', 'digest', 'projects'].includes(k)) ||
        typeof p.id !== 'string' || !ID.test(p.id) || seenIds.has(p.id) ||
        !['owner', 'agent'].includes(p.role) || typeof p.digest !== 'string' || !TOKEN.test(p.digest) ||
        seenHashes.has(p.digest) || !p.projects || typeof p.projects !== 'object' || Array.isArray(p.projects)) deny();
    const projects = Object.create(null);
    for (const [project, scopes] of Object.entries(p.projects)) {
      if (!ID.test(project) || !Array.isArray(scopes) || !scopes.length ||
          scopes.some(k => !SCOPES.includes(k) || (p.role === 'agent' && k === 'approval')) ||
          new Set(scopes).size !== scopes.length) deny();
      projects[project] = scopes;
    }
    if (!Object.keys(projects).length || Object.keys(projects).length > 32) deny();
    seenIds.add(p.id); seenHashes.add(p.digest);
    principals.push({ id: p.id, role: p.role, digest: p.digest, projects });
  }
  if (principals.filter(p => p.role === 'owner').length !== 1) deny();
  return principals;
}
function respond(status, body) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
}
async function readJson(req) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new QueueError(415, 'json_required');
  const size = req.headers.get('content-length');
  if (size !== null && (!/^\d+$/.test(size) || Number(size) > 8192)) throw new QueueError(413, 'body_too_large');
  if (!req.body) throw new QueueError(400, 'json_required');
  const reader = req.body.getReader();
  const chunks = []; let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 8192) { await reader.cancel(); throw new QueueError(413, 'body_too_large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const buffer = new Uint8Array(length); let at = 0;
  for (const chunk of chunks) { buffer.set(chunk, at); at += chunk.byteLength; }
  try {
    const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer));
    fields(input, Object.keys(input ?? {}));
    return input;
  } catch { throw new QueueError(400, 'invalid_json'); }
}
export function createHandler({ config, compare, run }) {
  return async request => {
    try {
      const url = new URL(request.url);
      // No wildcard CORS or cross-origin browser session. No query-string credentials.
      const m = /^\/v1\/projects\/([a-z][a-z0-9-]{0,63})\/([a-z]+)$/.exec(url.pathname);
      if (!m || url.search || !ACTIONS.includes(m[2])) throw new QueueError(404, 'not_found');
      if (request.method !== 'POST') throw new QueueError(405, 'post_required');
      if (request.headers.has('origin')) throw new QueueError(403, 'browser_origin_not_allowed');
      const principals = parseConfig(config());
      const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      if (!token) throw new QueueError(401, 'unauthorized');
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(token)));
      let actor;
      for (const p of principals) if (compare(digest, bytes(p.digest))) actor = p;
      if (!actor) throw new QueueError(401, 'unauthorized');
      const [, project, action] = m;
      if (!Object.hasOwn(actor.projects, project)) throw new QueueError(403, 'project_forbidden');
      const input = await readJson(request);
      // Cloudflare RPC only accepts serializable plain records; the auth parser uses
      // a null-prototype dictionary internally. Copy own fields after validation.
      const safe = principals.map(({ digest: _, projects, ...p }) => ({ ...p, projects: { ...projects } }));
      const verified = safe.find(p => p.id === actor.id);
      const result = await run(project, verified, action, input, safe);
      return respond(200, { ok: true, result });
    } catch (error) {
      if (error instanceof QueueError) return respond(error.status, { ok: false, error: error.code });
      // Never emit exception details, auth headers, task payloads, or lease tokens.
      return respond(503, { ok: false, error: 'service_unavailable' });
    }
  };
}
