# TALAL HUB V9.2 — GitHub monitoring

This stacked development branch extends V9.1 without changing its encrypted local records or approval rules.

- Public, read-only REST requests for the INCIRA PRO operations repository, INCIRA Store repository, and TALAL HUB repository. No token, bearer credentials, private repository address, user record, or user-entered URL is sent. MY HOME 360 continues using the existing manual project records.
- Each card displays the last default-branch commit, up to five open PRs sorted by update time, up to five recently updated open issues (and the indexed total, unless incomplete), and GitHub Actions information for the exact default-branch HEAD and most recently updated open PR HEAD. Only the ten newest matching runs are retrieved, then the newest result of each workflow is shown. A successful run is not proof of deployment, complete coverage or final approval.
- Polling occurs every 30 minutes with the dashboard open and visible. Manual refresh is limited to one per five minutes. Rate-limit responses postpone requests; prior complete in-memory data is visibly marked stale when outdated or when a request fails. Navigating away, locking, or hiding the dashboard aborts in-flight requests. No GitHub response is persisted to application storage or service-worker cache.
- The browser connects directly to the GitHub public API. There is no new service or subscription. The private repo remains manual intentionally to avoid embedding credentials in the static Hub.
- Tests: `node --test tests/*.test.cjs` and existing Playwright mobile scenario extended with deterministic public-GitHub fixtures. Real iPhone verification remains separate.
- V9.2 uses the V9.1 review branch as its base. Do not merge or publish until the owner approves the stacked changes, and review the PR ordering first.
