// Separate synthetic-data staging entrypoint; never use for production.
import app from './worker.mjs';
export { TeamQueue } from './worker.mjs';
const reply = (status, error) => Response.json({ ok: false, error }, {
  status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});
export default {
  async fetch(request, env) {
    const expiry = typeof env.STAGING_UNTIL === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(env.STAGING_UNTIL)
      ? Date.parse(env.STAGING_UNTIL) : NaN;
    const now = Date.now();
    // Fail closed; no unbounded endpoint activation. A new scoped authorization is needed to extend.
    if (!Number.isFinite(expiry) || expiry <= now || expiry - now > 3600000) return reply(503, 'staging_disabled');
    const url = new URL(request.url);
    if (!/^\/v1\/projects\/relay-qa(?:-other)?\/[a-z]+$/.test(url.pathname) || url.search)
      return reply(404, 'staging_project_only');
    try {
      // Cloudflare rate limiting is location-local; this is not a financial spending cap.
      if (!(await env.STAGING_RATE_LIMIT.limit({ key: 'relay-staging' })).success)
        return reply(429, 'staging_rate_limited');
    } catch { return reply(503, 'staging_rate_limit_unavailable'); }
    return app.fetch(request, env);
  },
};
