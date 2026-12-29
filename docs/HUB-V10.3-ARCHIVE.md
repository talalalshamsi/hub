# HUB V10.3 — continuity, immutable archive and recovery evidence (draft)

The separate change builds on the reviewed V10.2 relay. It does not deploy
Cloudflare, schedule any job, wake any member or change production data.

## Archive a completed workflow without stopping ongoing work

The owner can preview an explicit list (up to 100) of completed tasks with
`archivepreview` body `{"taskIds":["work-a","review-a","approval-a"]}`.
Select only a finished workflow that needs no further review or approval:
archived IDs cannot be used as dependencies for future tasks. Any retained
(active **or completed**) task that depends on a selected task blocks archiving.

Then the owner explicitly confirms `archivecommit`: use a new unique batchId,
the preview's sorted taskIds, revision as expectedRevision, **completionSequences**
from the preview in exactly the same order, and confirm = "archive_completed".
The commit rechecks evidence and dependencies. Unrelated tasks and heartbeats
may continue even if the project revision advances. The selected completion
sequence is immutable. Repeat the exact commit after a lost response to return
the prior summary; changed parameters under the same batch ID fail.

Within one SQLite transaction the full completed tasks, events and receipt
identities move into separate append-only archive rows with permanent tombstone
indexes for task IDs and claim request IDs. Active rows shrink only after those
records are inserted. Errors roll back everything. Leases are never archived or
returned. Archived task IDs and receipts cannot be used for new work or replay,
and event sequence numbers never restart. This is intentionally not deletion.

Owner-only `archivelist` returns batch summaries, `archiveget` takes a batchId
and returns immutable evidence. These operations and `snapshot` are read-only
and bypass expiry/writes, even if the active audit is full. Snapshot returns
active records, event and receipt identities (not lease credentials), archive
summaries, and the current revision. It can include a lease state whose time
has already elapsed: evidence, not live presence. Archive and snapshot require
a currently authorized owner for that project over the existing authenticated
API. No project data is pooled.

Capacity remains bounded: at most 100 archived batches, 100 tasks per batch,
1 MB per batch plus tombstones, in addition to the existing active bounds.
At the archive limit the system fails closed: no old evidence is purged and
operator must establish an approved retention/rollover plan. Archive only
workflows the owner explicitly authorizes; no automatic deletion or schedule.

## Encrypted evidence export and recovery

On an authorized owner host, set private TEAM_RELAY_URL, TEAM_RELAY_TOKEN and a
separately generated, securely stored 32-byte random hex TEAM_RELAY_ARCHIVE_KEY
through an approved secure environment, not chat, GitHub, CLI arguments or
logs. Keep this key separate from owner and member credentials. Example
operations (filenames in a private restricted directory):

    node relay/archive-client.mjs project snapshot project.recovery.enc
    node relay/archive-client.mjs project archiveget batch.archive.enc batch-a
    node relay/archive-client.mjs project inspect project.recovery.enc

Authenticated AES-256-GCM encryption uses a fresh random 96-bit IV, project
bound as AAD; the file is opened exclusively with mode 0600 and fsynced.
No plaintext output from export; never overwrite an existing backup. On Windows
use restricted filesystem ACLs as Unix permissions may not map exactly.
Wrong key, wrong project or tampered bytes fail. Export the snapshot **and**
each listed archive batch to retain all historical evidence, then verify by
opening each encrypted file with the proper key. Store the encryption key
separately; a lost key cannot be recovered by the service.

The local inspect operation decrypts and returns evidence and a reconciliation
list, not live approval or task execution. There is deliberately **no live
restore/import endpoint**: restoring old queue state could repeat actions that
finished after the snapshot. For actual catastrophic loss, freeze old clients
and verify external systems/checkpoints, reconcile each unresolved task
(including previously queued ones), and create only explicitly approved new
follow-ups with new IDs. Never silently reuse old approval verdicts or lease
tokens. This provides verified read-only recovery of evidence, not automatic
rehydration of a production database. No backup was taken from real projects.

## Maximum lease and narrowed permissions

The sliding 10-minute lease has a non-renewable maximum of four hours from
claim (chosen conservatively for QA; owner can revise policy before deployment).
At the hard limit, an unstarted task safely requeues subject to attempt limit;
a started task enters handoff and must not automatically execute again. The
owner must verify external work stopped and supply a checkpoint. Independent
tasks proceed. A revoked task-kind or changed owner/agent role may not re-read
a prior lease or mutate it. Existing v1 state migrates on the next successful
write, derives the hard deadline from the original claim event, and keeps audit
sequence history. Old code rejects v2 rather than allowing duplicate IDs.

## Verification and rollout gate

Node tests validate archive dependencies, stale completion evidence, replay,
project isolation, restart, atomic rollback at a synthetic storage failure,
full-audit recovery, hard limit and permission narrowing, v1 migration, encrypted
file roundtrip/tamper/wrong project/wrong key and refusal to overwrite.
Pinned local Cloudflare workerd QA exercises actual Durable Object transactions.
These are local/emulated tests, not an actual account deployment. No account
resources, permissions, secrets, or live data are created.

Rollback: prior code accepts only state version 1 and will intentionally reject
a state migrated to version 2. Do not deploy the older runtime to an active v2
database. Freeze operations and preserve all DB tables/archives; verify backup
evidence; roll forward with a compatible reviewed fix. Test a synthetic copy
first. An independent review, real staging Cloudflare run and verified billing,
token rotation/revocation and approved member integration remain release gates.
