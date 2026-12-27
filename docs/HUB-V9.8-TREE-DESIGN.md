# TALAL HUB V9.8 — shared tree design

Based on the V9.7 draft PR #8, HEAD `6c3099b9001d3ad709c4867d723adedf309598ff`. The owner asked to unify all pages before release and provided a hierarchy reference on 26 December 2026.

- Root: TALAL HUB (opens its existing project detail).
- First level: INCIRA, MY HOME 360, UAE Calendar, Jamiya, Almazaji, Subscriptions; custom projects remain visible. Subscriptions opens the existing calendar, not a new data store.
- INCIRA keeps its four existing independent workspaces.
- Shared title component, consistent cards, buttons, fields, sheet styles, navigation, desktop/mobile width, focus indicators, system dark/light palette, reduced motion.
- All data IDs, migrations, encryption, backup logic, public and private link defaults are unchanged. No new dependencies or external services.
- Offline cache updated to V9.8 and includes the new stylesheet; unrelated caches remain isolated.
- Automated checks: node unit suite; visual/navigation browser regression covering tree branches, all six pages, 320/390/1280 px, dark/light, cached design and offline reload; existing data/backup/subscription/organization browser suites. The browser binaries were not installed in this local environment; GitHub CI must verify the browser checks.
- Release gate: review the exact draft head, verify actual iPhone appearance, receive owner approval for deployment/merge. Keep current private test V9.7 until approved; this change does not deploy anything.
- Rollback: revert the V9.8 change set, keeping V9.7's encrypted data and private override file.

## V9.8.1 actual device update fix

Talal's iPhone screenshot showed the new palette but the old command-center HTML. The old worker's cache-first unversioned scripts can reproduce this mixed-version state. Version all local executable/style/manifest URLs, precache the exact versioned URLs from fresh network, and disable service-worker HTTP cache for update checks. Existing vault keys and data are unchanged. Browser upgrade regression uses the actual prior worker and project script, saves a synthetic encrypted note, tests the first updated navigation while the old worker still controls it, then verifies the new offline cache and record preservation.

## V9.8.2 — owner personal page replacement

The owner supplied a replacement personal identity share URL. Keep the Almazaji branch and records; supply the new URL through the owner-only configuration, never in the public GitHub source. Migrate only the exact former default when a valid owner override is present. Preserve other URLs, explicit clears, notes, project histories and other projects. Version assets and cache to avoid mixed releases. Existing personal website remains untouched as rollback material pending an explicit permanent deletion decision.
