// Run on an explicitly authorized agent host. No credential is accepted on the command line.
import { readFile } from 'node:fs/promises';
import { ID } from './queue.mjs';
const [project, action, file] = process.argv.slice(2);
const url = new URL(process.env.TEAM_RELAY_URL ?? '');
const token = process.env.TEAM_RELAY_TOKEN ?? '';
if (!ID.test(project ?? '') || !/^[a-z]+$/.test(action ?? '') || !/^[a-f0-9]{64}$/.test(token) ||
    url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1'))) {
  throw new Error('Provide valid project/action and private TEAM_RELAY_URL / TEAM_RELAY_TOKEN environment values');
}
const input = file ? await readFile(file, 'utf8') : '{}';
if (Buffer.byteLength(input) > 8192) throw new Error('Input exceeds limit');
const result = await fetch(new URL('/v1/projects/' + project + '/' + action, url), {
  method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
  headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: input,
});
console.log(await result.text()); // May contain a lease credential: keep stdout private.
if (!result.ok) process.exitCode = 1;
