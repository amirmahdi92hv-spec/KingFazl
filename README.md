# KingFazl

A Persian RTL dashboard for preparing a message to a public Telegram username and opening the official Telegram chat for manual review and sending.

## Environment variables

- `ADMIN_PASSWORD`: dashboard login password.
- `SESSION_SECRET`: long, random secret used to sign the dashboard session cookie.

No Telegram bot token, Business connection, phone number, login code, or Telegram session is required or stored.

## Run locally

```bash
npm install
npm run dev
```

## Sending model and safety

- The dashboard accepts a public Telegram username and message text.
- It opens the official `https://t.me/<username>?text=...` handoff link.
- The user reviews the recipient and message and presses Send inside Telegram.
- The dashboard does not log into personal accounts, store Telegram sessions, or send messages directly.
- Direct Telegram sending API routes are disabled.
- The activity list records only prepared drafts/handoffs in the current browser session; it does not claim delivery.
