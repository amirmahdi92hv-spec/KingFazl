# KingFazl Platform API

This is an isolated Cloudflare Worker API. It does not replace the existing Next.js dashboard.

## Implemented endpoints

- `GET /health` — public service health check.
- `POST /api/auth/telegram` — validates Telegram Mini App `initData` using the bot token and returns the account profile.
- `GET /api/me` — returns the authenticated account.
- `GET /api/projects` — lists up to 50 non-archived projects.
- `POST /api/projects` — creates a draft project; enforces the three-project limit.

Authenticated routes require the original Telegram `initData` in the `X-Telegram-Init-Data` header. The API validates its HMAC and freshness on every request. Never accept a client-supplied Telegram numeric ID as proof of identity.

The configured manager ID is `6597994703`. It is compared only after Telegram's signature has been verified.

## One-time configuration still required

1. Replace `REPLACE_WITH_KINGFAZL_D1_DATABASE_ID` in `wrangler.jsonc` with the ID of the existing `kingfazl-db` database.
2. Install dependencies: `npm install`.
3. Add the bot token as a Worker secret: `npx wrangler secret put BOT_TOKEN`.
4. Set `FRONTEND_ORIGIN` to the exact deployed frontend origin when the frontend is ready to call this API.
5. Apply migrations locally, inspect the schema, then apply remotely only after confirming the database ID and target environment.

## Local development

From this directory:

```bash
npm install
npm run dev
```

## Production database migration

After confirming the database ID and configuration:

```bash
npm run db:remote
```

Do not run the remote migration against an unverified database. The API intentionally has no payment approval, build execution, or public deployment endpoint yet; those require additional authorization, audit, and isolation controls.
