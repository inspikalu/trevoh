# 🛠️ Trevoh Bot: Local Testing Guide

To verify the bot's behavior and see live trades without waiting for Cloudflare's 1-minute cron cycle, follow these steps to test locally on your machine.

## 1. Start the Dev Server
In the `trevoh-bot` directory, run:
```bash
npm run dev
```
This starts a local server (usually at `http://localhost:8787`) and simulates the Cloudflare environment, including the **KV Storage** (where the bot's state is persisted).

## 2. Trigger a Trading Tick (Cron)
While `npm run dev` is running in one terminal, open another terminal and run:
```bash
npx wrangler scheduled --local
```
This command manually triggers the `scheduled` handler in the bot. You will see the **[BRAIN]** and **[MARKET]** logs appear in the first terminal.

## 3. Test Telegram Webhooks
To test commands (like `/run` or `/balance`) locally, you can send mock POST requests to the dev server:
```bash
curl -X POST http://localhost:8787 -H "Content-Type: application/json" -d '{
  "update_id": 12345,
  "message": {
    "message_id": 1,
    "chat": { "id": YOUR_CHAT_ID, "type": "private" },
    "text": "/run Testernigger"
  }
}'
```

---

### 💡 Pro Tip
Use the **`npx wrangler scheduled --local`** command repeatedly to simulate multiple market ticks. Since the bot now has **State Persistence**, it will compare the price from the first tick to the second tick and execute trades immediately! 🏛️🚀
