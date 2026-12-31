# Isolated Cloudflare relay QA

The stage entrypoint is deliberately separate from production. Only the two
synthetic project IDs `relay-qa` and `relay-qa-other` are accepted. An ISO UTC
expiry must be configured, no more than one hour in the future. If unset,
expired, invalid, or the rate-limit binding is missing, requests fail closed.
The rate limiter (50 calls per minute per location, shared across this stage)
does not cap spending or stop all incoming Worker invocations. No live agent,
real data, account token, or scheduled trigger is required.

Run locally with Node >=22.19:
- `npm ci --prefix relay/qa --ignore-scripts --no-audit --no-fund`
- `npm test --prefix relay/qa`

This uses pinned Miniflare/workerd with a SQLite Durable Object and verifies
actual RPC serialization, authorization, two simultaneous claims, persistence
after restarting workerd, project isolation, exact SHA review and approval,
handoff, and expiry/limits. All data and tokens are disposable fixtures.
Local test-only storage inspection simulates an expired lease without
waiting ten minutes. It is not a route or code bypass in the Worker.

## Cloud deployment procedure (requires verified billing and authorization)

1. Confirm Workers Free or separately authorized cost limit. Never change
   the account plan, account spending settings, existing Worker, DNS or
   credentials. Verify the named staging Worker does not exist, or stop.
2. The new stage is `talal-hub-relay-staging` only. Upload exactly the modules
   staging.mjs, worker.mjs, http.mjs, queue.mjs, storage.mjs, archive.mjs, archive-sql.mjs and the metadata in
   upload-metadata.json (REST multipart Worker upload). This is the *initial*
   deployment metadata, not an update; never reuse the initial migration on
   an existing script. Verify new Worker bindings point to its own DO and
   unique rate-limit namespace. No production resource bindings.
3. Verify workers.dev and preview URLs are disabled before any external
   testing; no custom routes or cron. The payload is intentionally disabled
   (empty STAGING_UNTIL and no auth secret). Once authorized, configure
   temporary synthetic test-only SHA-256 digests in a Worker secret and a
   short STAGING_UNTIL, then enable only the separate staging endpoint.
   Do not pass any live agent access token, account credential or actual
   project record. Keep the raw fixture tokens in an authorized ephemeral
   store, only for the test; no token in code, tickets, terminal arguments
   or reports.
4. Test exact endpoints, negative auth and scope checks, persistence,
   concurrency and handoff, then disable workers.dev and preview URLs and
   verify closure. The expiry is a backup safeguard, not a billing cap.
   Confirm no new schedule, route, charge or production modification.
5. Review the evidence, authorize actual agent integrations separately, and
   keep production gated until the independent security review and archive
   / recovery plan are complete. Local Workerd is not proof of cloud deploy.

Reference: Cloudflare Workers multipart upload metadata, Durable Objects
SQLite migration, Miniflare local testing and Workers pricing.

## Bounded staging smoke runner

`staging-smoke.mjs` is an operator-run test client, **not an agent
integration**, deployment script or scheduled job. It sends at most 48 calls
within a three-minute start-of-request budget (each call has a ten-second
timeout), and never retries a failed request automatically. The target must be
the isolated `https://talal-hub-relay-staging.<account-subdomain>.workers.dev`
origin; production, lookalikes, HTTP, path/query credentials and redirects are
rejected. The live CLI fails closed unless its operator explicitly sets
`TEAM_RELAY_QA_CONFIRM=run-synthetic-only` and the staging origin
`TEAM_RELAY_QA_ORIGIN`. Prepare `TEAM_RELAY_QA_TOKENS` securely in the process
environment: JSON with exactly five distinct, disposable 64-hex tokens under
owner, maker, backup, reviewer, other. Use the scopes described by
`newFixture()` in the source; provision the corresponding SHA-256 digests,
not the raw tokens, in the separately approved staging Worker secret.
Do not paste credentials into terminal arguments, chat, PRs, or logs.

After verifying the separate Worker, endpoint, short expiry, billing and
authorization, run from the repo root:

`node relay/qa/staging-smoke.mjs`

The smoke first checks the staging-only path guard, authentication and project
scope. Owner snapshots (which do not write or expire leases) must show clean
synthetic namespaces before any new task is created. It then verifies competing
claims, repeat receipt, required acknowledgment, heartbeat, guarded handoff,
continued independent work in the second project, exact-head review and owner
approval, archive redaction, project isolation and archived receipt rejection.
All references and Git heads are synthetic. The result only reports numeric
counts; it does not print response bodies, raw tokens or leases. On failure,
the synthetic state remains as evidence. **Never clear or retry blindly**:
inspect the dedicated test data and close the endpoint; a second run refuses
existing evidence. Closing the stage endpoint and verifying its closure remain
separate operator actions; this script cannot change Cloudflare settings, reset
data, prove zero charges, run real agents, or touch production.

The Node suite exercises actual HTTP/SQLite locally (staging path guard emulated);
the pinned workerd suite runs the same smoke against the real staging wrapper,
Durable Object and rate limit binding locally. Neither proves a live Cloudflare
deployment.
