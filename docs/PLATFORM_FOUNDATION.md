# KingFazl platform foundation

This branch is a safe foundation layer for the KingFazl product platform. It deliberately does not replace the existing Telegram handoff/dashboard application on `main`.

## Current scope

- Cloudflare D1-compatible SQLite schema in `migrations/0001_init.sql` plus database-enforced project quota triggers in `migrations/0002_project_limit.sql`.
- An isolated Cloudflare Worker API in `worker/` with Telegram Mini App `initData` verification, account bootstrap, and basic project list/create endpoints.
- Core entities: users, projects, wallet ledger, top-up requests, orders, notifications, audit log, settings, and build jobs.
- Telegram numeric user ID is stored as text to avoid integer-width assumptions.
- Wallet values are integer Toman; never use floating point for money.
- Top-up approval must be a server-side admin action after independent payment verification. An uploaded receipt alone is not proof of payment.
- Idempotency keys protect wallet and order operations from duplicate submissions.
- Generated project code must run in an isolated build environment, never inside the API Worker.

## Deployment architecture (cost-conscious)

1. Cloudflare Worker: small API layer; validate Telegram Mini App `initData` server-side and enforce authorization on every request.
2. D1: one primary database initially. Keep data model ready for later partitioning, but do not create multiple databases prematurely.
3. R2: user uploads, receipts, and generated project artifacts. Store object keys in D1, not file bytes.
4. Queues (only when needed): asynchronous build jobs and notifications. Avoid keeping a request open while an AI build runs.
5. Static frontend: serve cached assets from Cloudflare; keep API responses small and cache only public, non-personal content.
6. Secrets: use Worker secrets, never commit bot tokens, API keys, card data, passwords, or session secrets.

## Product rules to enforce in API transactions

- A user may own at most 3 non-archived projects.
- A user may have at most 1 project in `building` state at a time.
- KF1/KF2/KF3 pricing, quotas, model routing, and feature flags come from admin-managed settings, not hard-coded UI values.
- Preview artifacts expire after 72 hours; delete generated artifacts from R2 after expiry while retaining only the project metadata/source according to the product's retention policy.
- Wallet ledger entries are append-only. Balance changes and ledger writes must be performed atomically in a D1 batch/transaction pattern and protected by idempotency keys.
- Never mark a top-up as paid solely because a receipt was uploaded.

## D1 usage and performance rules

- Use prepared statements and bound parameters everywhere.
- Add indexes for actual filter/order columns; avoid unbounded `SELECT *` scans.
- Paginate all project, transaction, notification, and audit lists.
- Select only required columns; aggregate counts server-side.
- Batch related SQL statements to reduce per-request overhead.
- Keep large files in R2, not D1.
- Track D1 `rows_read`, `rows_written`, database size, Worker requests, and CPU time before scaling.
- Start with one D1 database. D1 databases are separate SQLite databases, not shards that automatically behave as one relational database. Cross-database atomic transactions and joins are not available; partition only after measuring a real bottleneck.

## Before production

- Complete API authorization tests and a security review for the Worker authentication and project endpoints.
- Run both migrations against local D1 and add automated integration tests against the actual Worker runtime.
- Add rate limits, CSRF/origin protections where applicable, audit coverage, and admin authorization.
- Add backup/restore drills and an explicit retention policy.
- Configure deployment bindings and secrets in Cloudflare; do not commit credentials.
- Run automated tests and a security review before connecting real payments or public users.

## Apply the migration

After `worker/wrangler.jsonc` is configured with the real D1 database ID and a D1 binding named `DB`, apply migrations locally first, then remotely:

```bash
npx wrangler d1 migrations apply kingfazl-db --local
npx wrangler d1 migrations apply kingfazl-db --remote
```

Do not run the remote migration until the Worker binding and environment are confirmed. The Worker still requires the `BOT_TOKEN` secret and the exact `FRONTEND_ORIGIN` variable before the Telegram Mini App can authenticate from the deployed frontend.
