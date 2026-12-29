# TALAL HUB — durable task relay (phase 2, draft)

## What is actually implemented

A server-side task inbox/outbox, independent of the browser or any AI vendor.
The same queue reducer runs inside real SQLite transactions locally and the
Cloudflare Durable Object adapter. Each project is isolated. Tasks persist after
restart, independent work can continue while other work is unavailable, and the
owner can inspect an ordered audit and evidence references.

No external agent is connected, woken, or assumed online. There is no production
deployment, scheduler, provider API request, automatic merge/publish, or change
to the existing PWA. This source is generic; do not add live project records,
provider credentials, personal data, or proprietary team discussions to this repo.

## Operations

All operations are authenticated JSON POSTs to
`/v1/projects/<project>/<operation>`. Authorization: Bearer (32 random bytes,
lowercase hex). The service stores only SHA-256 digests in its secret
configuration. Roles and per-project task-kind permissions are fixed in that
configuration. Agent identity never comes from JSON input. Owner-only status
redacts leases. Claim returns one private lease to its actual holder.

| Operation | Body |
| --- | --- |
| create (owner) | id, kind, reference, primary, fallback[], fallbackSeconds, dependencies[], priority; expectedHead for review/approval |
| status (owner) | {} |
| claim | requestId (reuse for retry of the same claim; new ID for new poll) |
| ack, start, heartbeat | taskId, lease |
| complete | taskId, lease, reference, head; verdict for review/approval |
| release | taskId, lease; checkpoint (required after start) |
| recover (owner) | taskId, checkpoint, next |

References are repository issue/PR identifiers (`example/project#1`), never
arbitrary URLs or message content. The exact 40-character lowercase Git SHA
is required for completion and must match the review/approval target.
A review must depend on completed work at that SHA; previous contributors,
including contributors before a handoff, cannot review it. An approval must
depend on passing review(s) at the same SHA and can be claimed only by the
configured owner. A negative verdict blocks dependents. These are recorded
statements, not verification of external GitHub evidence or actual approvals
at GitHub. Before real release the owner must verify evidence and use existing
GitHub controls.

A claim is not delivery: ack is explicit, and start is a separate operation.
Leases expire after 10 minutes without heartbeat. Before start, expiration
allows another eligible claimant; after start it enters handoff, never automatic
re-execution. The owner must independently establish that external work has
stopped, then supply a checkpoint and an authorized next assignee. The service
cannot fence external GitHub writes or establish that an absent process stopped.
Default fallback eligibility is 10 minutes after prerequisites finish (set by
owner per task). Five claims maximum; repeated failures need an explicit new
follow-up task. No automatic retry of external operations. Independent work is
never blocked by a waiting task, subject to one active lease per agent per
project. A successful authenticated operation records last contact, not live
presence. Empty polls are not retained as claim receipts. Completed claim
receipts cannot be reused; on lost completion response inspect owner status.

## Local operation (Node 22.13+ or 24; no npm dependencies)

Run `node --test tests/relay.test.mjs` from repo root. For a local-only service,
set TEAM_RELAY_DB to a file in a private directory with restricted filesystem
permissions and TEAM_AUTH_JSON through the secure environment (never commit).
Run `node relay/local.mjs`. It binds 127.0.0.1:8788 only.

TEAM_AUTH_JSON is an array with exactly one owner and one or more optional
agents. Each entry has id, role (owner/agent), digest (64 lowercase hexadecimal
characters), projects mapping project ids to allowed task kinds (work/review/
approval). Only owner can have approval. Use independently generated random
tokens, hash each exact token string (UTF-8) using SHA-256, and provision original
tokens privately to the intended client only. Do not paste secrets into chat,
issue comments, or command-line arguments. No credentials are generated or
provisioned by this PR.

A client on an authorized host can use `node relay/client.mjs <project> <operation> [private-input.json]`
with TEAM_RELAY_URL / TEAM_RELAY_TOKEN privately provided in its environment.
The client rejects insecure non-loopback endpoints and redirects. Its stdout
can contain lease credentials and is private. Polling and heartbeat are
explicit client operations: nothing runs on a schedule by default.

## Production gate — not yet authorized or tested

The Cloudflare adapter `relay/worker.mjs` requires a separate approved Worker,
a SQLite-backed Durable Object class TeamQueue (binding TEAM_QUEUE), and the
TEAM_AUTH_JSON secret. No new Worker, config resource, migration or secret has
been created. Use an approved Cloudflare deployment configuration, supported
compatibility date, SQLite DO migration, HTTPS, ingress rate limiting and
separate scoped credentials. Execute platform integration tests against the
actual Durable Object transaction, RPC, project isolation and restart before
enabling a member. Test rotation/revocation, quotas, and recovery. Do not publish
until the owner authorizes this and reviews any charges. This queue alone
cannot activate existing consumer chat sessions: each member needs to be
connected through a supported and approved client or provider adapter. Do not
replace existing members with API identities silently.

Storage is intentionally bounded (300 tasks, 1,500 claim receipts, 5,000 audit
events, 1 MB serialized state per project); it fails closed on capacity rather
than dropping evidence. An archive/export and operator recovery plan must be
implemented and tested before continuous high-volume production use.

V10.3 adds safe archive, evidence recovery and bounded leases; see [HUB-V10.3-ARCHIVE.md](HUB-V10.3-ARCHIVE.md) when using the newer draft.
