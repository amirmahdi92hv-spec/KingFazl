# KingFazl Platform API

Cloudflare Worker API for the KingFazl Telegram Mini App.

## User API

All private routes require fresh, signed Telegram Mini App `initData` in `X-Telegram-Init-Data`.
- `GET /health`
- `POST /api/auth/telegram`, `GET /api/me`, `GET /api/pricing`
- `GET|POST /api/projects`; `GET|PATCH /api/projects/:id`
- `GET /api/wallet`
- `GET|POST /api/topups`; `POST /api/topups/:id/receipt`
- `GET|POST /api/orders`; `POST /api/orders/:id/pay`
- `GET /api/notifications`; `POST /api/notifications/:id/read`
- `GET|POST /api/support`; `GET|POST /api/support/:id`
- `POST /api/ai/plan`; `GET /api/ai/usage`; `GET /api/ai/sessions`; `GET /api/ai/sessions/:id`
- `POST /api/projects/:id/generate`; `GET /api/projects/:id/artifact` — creates a static HTML preview with a 72-hour expiry.

## Admin API

Admin access is granted only to the verified Telegram numeric ID in `ADMIN_TELEGRAM_ID`.
- `GET /api/admin/overview`
- `GET /api/admin/users?q=`
- `GET /api/admin/projects`
- `GET /api/admin/topups`
- `POST /api/admin/topups/:id/review` with `{ "decision": "approve"|"reject", "payment_verified": true, "note": "..." }`
- `GET /api/admin/topups/:id/receipt`
- `GET /api/admin/support`; `POST /api/admin/support/:id`
- `POST /api/admin/users/:id/status`
- `GET|PATCH /api/admin/settings` — keys: `platform`, `pricing`, `payment`, `ai`, `limits`
- `GET /api/admin/audit`

## Telegram bot

The deployment workflow configures a webhook at `/telegram/webhook` using `TELEGRAM_WEBHOOK_SECRET` and sets the Mini App menu button. The bot handles `/start`, `/support`, and `/help`.

## Security and money handling

- Telegram `initData` HMAC is verified server-side and rejected when older than 24 hours or dated in the future.
- Wallet amounts are integer Toman. Posted ledger entries are immutable.
- A top-up receipt is not proof of payment. An admin must independently verify the bank credit before approving.
- Order prices are server-side settings, never trusted from the client. Payment uses a unique ledger idempotency key.
- Projects are capped by per-user limits and a database trigger; one active build per user is enforced by a unique partial index.
- AI planning uses the Cloudflare Workers AI binding and persists session messages in D1. It creates plans, not executable deployments.
- Generated previews are static HTML only. They do not run scripts, connect to external APIs, or deploy production apps.
- Generated code must run in a separate isolated build environment, never in this API Worker.

## Required configuration

- D1 binding: `DB` → `kingfazl-db`
- Workers AI binding: `AI`
- Worker secrets: `BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`
- Variables: `ADMIN_TELEGRAM_ID`, `FRONTEND_ORIGIN`, `WEB_APP_URL`
- Receipt files are stored privately in D1 up to 1 MB when R2 is disabled; with R2 enabled the limit is 5 MB. R2 is optional.
- AI usage is capped at 5 requests per user per UTC day by default (admin setting can raise it up to 20).

## Deploy and migrations

GitHub Actions typechecks, configures secrets, applies additive D1 migrations remotely, deploys the Worker, runs a health smoke test, then configures the Telegram webhook and menu. The remote database ID is defined in `wrangler.jsonc`.
