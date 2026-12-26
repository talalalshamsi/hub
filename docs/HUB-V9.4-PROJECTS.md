# TALAL HUB V9.4 — project-first workspace

Baseline: V9.3 integration candidate, PR #6 at 299506745a04d1ace6191762c411cc42b44d58ce. This draft supersedes that candidate only if the owner chooses it. The original branch and production remain untouched.

## Scope
- Mobile-first projects home, compact actual-record metrics, direct project selection, focused details before optional technical/team panels, global local search across projects, records, links and documents.
- Six project groups, nine separated workspaces: INCIRA PRO (operations, storefront, 3D studio, marketing), MY HOME 360, TALAL HUB, UAE Calendar, Jamiya, and Almazaji personal identity. Add new workspaces directly in the encrypted vault, rejecting duplicate/excluded names and unsafe links. Existing HR/family exclusions retained.
- Existing data keys, notes, documents, links, subscriptions, encrypted vault and backup structure retained. No application databases are merged, no passwords/tokens collected, no new third-party integration. Unknown application endpoints intentionally remain user-configurable; the prior public GitHub monitoring allowlist remains unchanged.
- Version/cache 9.4; service worker only evicts Hub-owned older caches. No live writes or automatic actions in linked apps.

## Verification and rollback
- Node tests plus existing Chromium/WebKit scenarios on synthetic data; extended assertions for six groups, independent INCIRA workspaces, new custom project and encrypted reload, global search, backup/restore of additional areas.
- Owner-only staging preview can be updated at the existing isolated URL, after CI confirmation. Retain the V9.3 commit as rollback; do not merge or deploy production.
- Physical iPhone and independent review remain required.
