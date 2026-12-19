# KingFazl

KingFazl is a Persian, RTL idea-to-project workspace delivered as a Telegram Mini App. It combines project management, an AI planning studio, a wallet with manual top-ups, support, notifications, and admin controls.

## Live services

- Mini App: https://kingfazl-itglts3ov-footkf.vercel.app
- Telegram bot: https://t.me/KingFazlmaker_bot
- Worker API: https://kingfazl-platform-api.amirmahdi92hv.workers.dev

## Current scope

- Persian RTL dashboard with separate navigation views for overview, projects, studio, wallet, support, notifications, and administration.
- Telegram Mini App authentication verified server-side using signed `initData`.
- Project creation and management, AI-assisted planning, saved AI sessions, multi-file source generation, downloadable ZIP bundles, and isolated HTML previews.
- Wallet ledger, orders, manual top-up requests, and receipt review by an administrator.
- Admin controls for users, projects, pricing/settings, top-ups, support, and audit history.

**This is an MVP foundation, not yet a full production app builder.** The AI can now produce a structured multi-file starter repository (source/config/README) and a separate sandboxed HTML preview, with a ZIP download. The platform does not yet install dependencies, compile or run generated applications, run automated tests against them, or deploy each user's project to its own production URL. Native mobile packaging is also not implemented.

## Local development

```bash
npm install
npm run dev
```

Useful checks:

```bash
npm run typecheck
npm run build
```

The Worker is in `worker/`; its deployment and database migrations are managed by `.github/workflows/deploy-kingfazl-worker.yml`.

## Configuration

Frontend:
- `NEXT_PUBLIC_KF_API_URL` — optional Worker API URL; defaults to the deployed API.

Worker secrets:
- `BOT_TOKEN` — Telegram bot token.
- `TELEGRAM_WEBHOOK_SECRET` — generated webhook verification secret.

Worker variables/bindings:
- `ADMIN_TELEGRAM_ID` — administrator Telegram numeric ID.
- `FRONTEND_ORIGIN`, `WEB_APP_URL` — allowed frontend and Mini App URLs.
- `DB` — Cloudflare D1 database.
- `AI` — Cloudflare Workers AI binding.
- `ASSETS` — optional private R2 bucket for receipt storage.

Never commit secrets or payment credentials to the repository.

## Payments and wallet

Wallet top-ups currently use a manual process: a user creates a top-up request, submits a receipt, and an administrator independently verifies the bank credit before approval. Uploading a receipt does not itself prove payment. No online payment gateway is connected yet; do not represent manual receipt review as an automatic card payment.

## Security notes

- Private API routes require fresh Telegram Mini App `initData` and server-side HMAC verification.
- Wallet balances are backed by an integer-Toman ledger; posted entries are immutable.
- Order prices are read from server-side settings and payment operations use idempotency protection.
- Preview HTML is sanitized/static, served with restrictive security headers, and isolated in a sandboxed frame.
- Do not execute generated project code inside the API Worker. A separate isolated build runner is required before installing dependencies, compiling, testing, or running generated applications.

## Deployment

Push changes to `kingfazl-platform-foundation` to run the Worker deployment workflow. The `main` branch and Vercel production branch are intentionally kept separate from this development branch. Confirm GitHub Actions and Vercel deployment status before treating a change as live.

## Support

Telegram support: [@Amir_git7](https://t.me/Amir_git7).
