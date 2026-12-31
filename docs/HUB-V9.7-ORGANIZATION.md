# TALAL HUB V9.7 — organized mobile workspace

Baseline: main 185596336ca6930e3624a3c5c7596f239437f820 (V9.6). This change intentionally increments rather than downgrades to V9.5. Production and other projects are out of scope.

## Changes
- One-time migration only updates exactly shipped old TARAF website and Instagram defaults to verified INCIRA links; old TikTok default becomes unlinked until its business account is confirmed. Custom URLs, labels, records and later intentional clears are preserved.
- Public personal social handles seed only an initially empty social list. Account search, compact rows and clear editing. No passwords or account authorization added.
- Multiple categorized and searchable note cards, explicit save/delete confirmation, global search and encrypted storage. Existing quick-note string stays in place for backwards compatibility with backups and older app data.
- Papers: classify by person and category, show due/undated counts, filter and search, preserve actual stored index, attachments and legal names. Date validation avoids malformed calendar events. Calendar export remains manual with two alarms; it is not live calendar sync.
- Compact mobile tabs and settings; destructive device reset tucked behind deliberate expansion and existing confirmation. Private project URLs remain owner-configurable (never embed credentials). Existing project isolation, owner-only links, vault/backup and subscription functionality retained.
- New note shape validated inside authenticated backup verification before mutation. Cache bump to hub-v9-7 includes new helper. No data migration outside the encrypted local vault.

## Verification
Node tests plus Chromium and mobile WebKit CI, including legacy notes, old default migration, notes CRUD/search, categories, encrypted backup/restore, calendar and offline. Local Chromium wrapper exists but executable is missing; rely on exact-head GitHub workflow evidence rather than claim local browser execution. Physical iPhone, especially Face ID and file import, requires owner testing. Do not merge/publish without owner decision and independent review. Rollback: return to V9.6 on the same origin; retain V9.7 encrypted backup first (older UI does not display new structured note cards; they remain stored in the vault).

## Release safety
No purchases, external data transfer, merge, production deploy or change to other applications. Use synthetic data for all checks.
