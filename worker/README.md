# KingFazl Platform API

Cloudflare Worker API for the KingFazl Telegram Mini App. All private routes require a fresh, signed Telegram Mini App `initData` value in `X-Telegram-Init-Data`. Never accept a client-supplied Telegram ID as authentication.

## Public
- `GET /health` — Worker and D1 health.

## User API
- `POST /api/auth/telegram`, `GET /api/me`
- `GET|POST /api/projects`; `GET|PATCH /api/projects/:id` (PATCH only archives).
- `GET /api/wallet`
- `GET|POST /api/topups` — create a pending manual top-up request; it never credits the wallet.
- `GET|POST /api/orders`; `POST /api/orders/:id/pay` — prices are read from admin settings and payment debits the wallet.
- `GET /api/notifications`; `POST /api/notifications/:id/read`
- `GET|POST /api/support`; `GET|POST /api/support/:id`

## Admin API
Admin access is granted only to the verified Telegram numeric ID in `ADMIN_TELEGRAM_ID`.
- `GET /api/admin/overview`
- `GET /api/admin/users?q=`
- `GET /api/admin/projects`
- `GET /api/admin/topups`
- `POST /api/admin/topups/:id/review` with `{ "decision": "approve"|"reject", "payment_verified": true, "note": "..." }`
- `GET|PATCH /api/admin/settings` — supported keys: `platform`, `pricing`, `payment`, `ai`, `limits`.
- `GET /api/admin/audit`

## Security and money handling
- Telegram `initData` HMAC is verified server-side and rejected when older than 24 hours or dated in the future.
- Wallet amounts are integer Toman. Posted ledger entries are immutable.
- A top-up receipt is not proof of payment. The admin review endpoint requires an explicit `payment_verified: true`; the operator must independently confirm the bank credit before approving.
- Order prices are server-side settings, never trusted from the client. Payment uses a unique ledger idempotency key.
- Projects are capped by per-user limits and a database trigger; one active build per user is enforced by a unique partial index.
- Generated code is not executed in this API Worker. A separate isolated build runner is required before enabling build execution.

## Required Worker configuration
- D1 binding: `DB` → `kingfazl-db`
- Worker secret: `BOT_TOKEN`
- Variable: `ADMIN_TELEGRAM_ID`
- Variable to configure before browser frontend use: `FRONTEND_ORIGIN` (exact HTTPS origin only).

## Deploy and migrations
The GitHub Actions workflow typechecks, uploads the bot token, applies additive D1 migrations remotely, then deploys the Worker. Run migrations only against the configured `kingfazl-db` database ID.
