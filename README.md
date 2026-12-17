# KingFazl

Persian RTL dashboard for manually composing and sending a single message through an explicitly connected Telegram Business account.

## Required environment variables

- `TELEGRAM_BOT_TOKEN`: Telegram bot token, stored only on the server.
- `TELEGRAM_BUSINESS_CONNECTION_IDS`: comma-separated Business connection IDs explicitly authorized for this app.

Copy `.env.example` to `.env.local` for local development. In production, add the values in Vercel Environment Variables. Never commit real secrets.

## Run locally

```bash
npm install
npm run dev
```

## Delivery rules

- This app uses the official Telegram Bot API Business `sendMessage` method.
- Each message is entered and sent manually to one numeric chat ID.
- Telegram enforces the connected account's chat access and reply permissions.
- The app does not use MTProto userbots, scrape contacts, bulk-DM arbitrary users, or bypass Telegram limits.
- A standard bot token alone is insufficient: the bot must be configured for Business and explicitly connected by the account owner. Add only connection IDs that Telegram has authorized.
