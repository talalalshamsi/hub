# V10.1 — Work continuity

This is an incremental local workflow feature on V10.0.1, not a new app or a live agent messenger. It uses the existing encrypted project record store; no network calls, API keys, permission changes, provider subscriptions, schedules, or new data stores. No source deployment is implied.

## How it works

1. Under Operations → Work continuity, the owner can record an agent's availability manually. It expires after four hours. Missing, old or invalid declarations are unknown, not proof of presence or message reception. The prior `sara` ID remains the single Muse member for compatibility, displayed as Sultan (Muse); Gemini is available as a separate member.
2. Classify records as independent parallel work, mandatory review/test, owner decision, or unclassified. Legacy records are not presumed safe to run. A record's optional dependencies refer to up to 12 IDs in its own workspace; missing, ambiguous, cyclic, incomplete and unverified dependencies block only that record. A previously completed dependency re-opened as pending also blocks it. The panel reports local actionability, not a live agent or received/started status.
3. Ready work is independent with verified dependencies and a recently declared available assignee. Work needing reassignment remains visible, while unrelated ready work can continue. A tracked handoff requires an available recipient, pending status, a new checkpoint and explicit owner confirmation of recipient qualification and avoiding duplicate work. The original owner, recipient, and next step are written into the existing local project history. No automatic handoff of blocked, completed, review or approval records. A recorded gate cannot be downgraded or dropped unfinished from dependency chains; recorded completion needs evidence. The app does not grant any authority to merge or deploy.
4. Availability records and workflow fields survive reload and encrypted export/restore. No secret, private notes or customer content is sent or included in public build source. All new work is local until the owner approves delivery integrations separately.

## Scope of next stage

An event-driven or authenticated inbox/outbox integration is still required for agents to receive tasks without manual polling. Existing communication source remains the authorized team channel, not public GitHub or this browser. A future transport must provide authenticated per-agent receipts, deduplication, project-scoped access, a durable pending queue and an explicit distinction between acceptance, pickup, completion and expiration. Do not auto-merge, deploy, change permissions or schedule jobs without authorization. Provider API agents are distinct from existing consumer chat identities; Muse wake-up is not established. This release does not pretend otherwise.

## Test and rollback

Run `node --test tests/*.test.cjs`, `node .github/scripts/check-html-scripts.mjs index.html`, and `git diff --check`. `tests/continuity.browser.cjs` exercises real local UI, absent vs. independent work, failed/cancelled handoff, gate dependency, encrypted reload and backup/restore, viewport checks. Chromium and WebKit workflows run on the stacked base. Physical iPhone and independent review remain required before the owner's release decision.

Rollback: close the isolated draft or use the prior V10.0.1 release; no production data migration has been made. Older versions do not understand the new workflow fields, so retain an encrypted backup and do not edit continuity records from older builds. Never use an older build to overwrite newer work. No production release in this change.
