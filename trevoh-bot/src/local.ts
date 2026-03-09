import { handleUpdate, runAgentTicks, Env, TelegramUpdate } from './index';
import { LocalStore } from 'trevoh-sdk';
import fs from 'fs';
import path from 'path';

// Parse wrangler.toml for environment variables
const wranglerContent = fs.readFileSync(path.join(__dirname, '../wrangler.toml'), 'utf8');

function extractVar(content: string, key: string): string {
  const match = content.match(new RegExp(`${key}\\s*=\\s*"([^"]+)"`));
  if (match) return match[1];
  throw new Error(`Could not find ${key} in wrangler.toml`);
}

const TOKEN = extractVar(wranglerContent, 'TELEGRAM_BOT_TOKEN');
const RPC_URL = extractVar(wranglerContent, 'RPC_URL');
const PYTH_URL = extractVar(wranglerContent, 'PYTH_URL');

// Mock KVNamespace backed by a LocalStore
class MockKVNamespace {
  private storePath = './.trevoh-local-kv.json';
  private store = new LocalStore(this.storePath);

  async get(key: string): Promise<string | null> {
    const val = await this.store.load(key);
    return val !== undefined && val !== null ? JSON.stringify(val) : null;
  }
  
  async put(key: string, value: string): Promise<void> {
    await this.store.save(key, JSON.parse(value));
  }
  
  async delete(key: string): Promise<void> {
    await this.store.delete(key);
  }

  async list(options?: { prefix?: string }): Promise<{ keys: { name: string }[] }> {
    try {
      if (!fs.existsSync(this.storePath)) return { keys: [] };
      const data = JSON.parse(fs.readFileSync(this.storePath, 'utf8'));
      const allKeys = Object.keys(data);
      const filtered = options?.prefix 
        ? allKeys.filter(k => k.startsWith(options.prefix!))
        : allKeys;
      return { keys: filtered.map(k => ({ name: k })) };
    } catch {
      return { keys: [] };
    }
  }
}

const mockEnv: Env = {
  TREVOH_KV: new MockKVNamespace() as any,
  TELEGRAM_BOT_TOKEN: TOKEN,
  RPC_URL: RPC_URL,
  PYTH_URL: PYTH_URL
};

// ─── 1. Telegram Long Polling (Simulates Webhooks) ───────────────────
let lastUpdateId = 0;
async function pollTelegram() {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/getUpdates?offset=${lastUpdateId + 1}&timeout=30`);
    const data = await res.json() as any;
    
    if (data.ok && data.result) {
      for (const update of data.result) {
        lastUpdateId = update.update_id;
        await handleUpdate(mockEnv, update as TelegramUpdate);
      }
    } else if (data.description) {
      console.warn('[Telegram API Warning]', data.description);
    }
  } catch (e: any) {
    if (e.message !== 'fetch is not defined') {
      console.error('[Polling] Error:', e.message);
    }
  }
  setTimeout(pollTelegram, 2000);
}

// ─── 2. Ultra-Fast Tick Loop (Simulates Cron) ────────────────────────
async function runTicksLoop() {
  try {
    await runAgentTicks(mockEnv);
  } catch (e: any) {
    console.error('[TickLoop] Error:', e.message);
  }
}

async function startLocal() {
  console.log('🚀 Starting Trevoh Bot in LOCAL DEVELOPMENT MODE...');
  
  console.log('🧹 Clearing Cloudflare Webhook to enable local polling...');
  await fetch(`https://api.telegram.org/bot${TOKEN}/deleteWebhook`);

  console.log('📡 Subscribing to Telegram commands locally...');
  pollTelegram();

  console.log('⏱️  Starting ultra-fast agent ticks (5s intervals)...');
  setInterval(runTicksLoop, 5000);
  runTicksLoop();
}

startLocal();

