# TALAL HUB V10 — Command Center

## Purpose

Evolve V9.8.2 in place from project navigation into the owner's single operational, monitoring and development cockpit. Keep the tree, independent workspace IDs, encrypted data and existing app links. No production rollout or merge is implied.

## Implemented foundation in this draft

* A local operations center with mutually exclusive queues: operations (tasks, next steps and specifications), monitoring (issues/blocked records), development (tests and records in review), decisions. Decisions remain visible as decisions even if blocked; finished records leave the open queues. Ordinary notes/links are not actionable unless explicitly marked blocked/in review.
* Project, assignee and status filters may be combined. INCIRA is one group but each work item retains its exact independent workspace and record ID; matching IDs in different workspaces are never merged. Priority favors blocked, overdue and urgent entries. Due dates use Asia/Dubai. Counts derive from recorded items, not from assumed uptime or agent availability.
* Each row opens the existing record editor, preserving the established evidence requirement for completion and encrypted write/history behavior. Filters do not write to the vault.
* Existing public GitHub read-only panel remains accessible from the command center. It monitors only its approved public allowlist while the app is open; local issue counts do not imply service health. There are no new outbound requests, credentials or cross-project database operations.
* Existing app design, local data, owner links, subscriptions, backups, and offline behavior remain in scope. Versioned assets and worker cache are updated to 10.0.0.
* Tests cover empty states, category counts, ordering, filters, identical IDs in different projects, exact row navigation, evidence completion, no interpolation of private notes/accounts/documents, markup escaping, dark/light, responsive and offline behavior.

## Next integration work (not implemented by this draft)

1. **Verified monitoring:** define the read-only, least-privilege server adapter for approved private GitHub resources and service health. Return explicit timestamps, source, scope and success/failure/unknown/stale; verify exact PR/commit CI. Protect secrets server-side, refuse unapproved repositories, retain no personal vault contents.
2. **Work lifecycle:** correlate authorized GitHub issues/PRs and team messages with the internal project and work item. Deduplicate by source IDs, preserve history, surface blockers and evidence. No fabricated status or claim that an unavailable agent is reachable. Keep the existing team communication channel separate from personal records.
3. **Owner decisions:** list pending decisions and evidence; an internal "complete" status is not production authorization. The owner alone may merge and publish.
4. **Reports and alerts:** aggregate actual verified records and telemetry with timestamps and limits. Continuous monitoring when the app is closed requires a separately authorized service; no purchases, secrets or permission changes in this draft.
5. **Gate:** independent review, exact-head CI, genuine iPhone test and owner approval before any production deployment. Use synthetic records for tests and no live database modifications.

## Rollback

Revert the V10 source changes or return to V9.8.2. This draft does not add or migrate vault schema fields; existing encrypted data, workspace IDs and backup formats remain unchanged. The UI queues are computed dynamically, and no operating tasks are created automatically.
