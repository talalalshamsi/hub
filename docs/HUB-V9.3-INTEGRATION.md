# TALAL HUB V9.3 — isolated integration candidate

This draft is a single candidate against the unchanged main baseline `ba88beb8c5afc4e03294623a2015e3b56e73d730`. No source PR was merged, closed, rebased or published to create it.

## Source snapshot

- Command center #2: `9574c9638c10f7c56f8f55dba8e9b787e9497e19`
- Public GitHub read-only #3 (contains #2): `3691721f4a738ebfb6aa1e6f9a397a8e2f08ad24`
- Subscriptions #4: `7815196b2fa75da409542fd4b94c94bddf357bf7`
- Authenticated backup and recovery #5: `e493540f3099eb18f693459c561a2925fa5c646a`

## Integrated decisions

- Version 9.3 / service-worker cache `hub-v9-3`; cache includes all six feature JS/CSS assets and bypasses other applications and external GitHub requests. Old HUB cache variants only are cleaned.
- Both command center and subscription entry remain visible. Excluded HR and family-tree shortcuts remain excluded without deleting their data. The CSP remains scoped to public GitHub read requests; no token is stored.
- Verified backup/restore requires backup PIN before replacement, an exclusive document lease on supporting browsers, an atomic IndexedDB restore/recovery record, and safe replay before unlock. The recovery record contains only encrypted prior/target vault metadata and encrypted prior attachments, is excluded from exports, and is removed after completion. If quota or cleanup prevents safe restoration, the app blocks mutation and requests retry. Legacy direct-PIN data and attachments are re-encrypted together.
- Current Chromium checks cover command center, public GitHub simulation, subscriptions, integrated encrypted backup/restore, legacy migration, interrupted restoration and second-tab rejection. WebKit mobile-viewport checks cover backup/restore and integrated records. All fixtures are synthetic.

## Required release gates

1. Verify current exact-head CI and independent review.
2. Close all old-version HUB tabs/PWA windows before upgrading; existing old-version pages do not participate in the new lease. On browsers without Web Locks, existing wrapped vault use remains available but restore/legacy migration fails closed.
3. Physical iPhone/Safari installed PWA: test PIN, Face ID, local backup/restore, actual calendar import, and restart/offline with synthetic data. Simulated interruption does not establish physical device power-loss durability.
4. Talal alone decides whether to merge this combined draft **instead of** individual #2–#5. Do not merge both versions of the same changes. Leave source drafts open until Talal decides how to close them. No production deployment or data migration is authorized by this draft.
