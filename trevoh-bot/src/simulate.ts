import { handleUpdate, runAgentTicks, Env, TelegramUpdate, getAgents, getWallets } from './index';
import { LocalStore } from 'trevoh-sdk';
import { Connection, PublicKey } from '@solana/web3.js';
import fs from 'fs';
import path from 'path';

const storePath = './.trevoh-sim-kv.json';
if (fs.existsSync(storePath)) fs.unlinkSync(storePath); // Start fresh simulation

class MockKVNamespace {
  private store = new LocalStore(storePath);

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
      if (!fs.existsSync(storePath)) return { keys: [] };
      const data = JSON.parse(fs.readFileSync(storePath, 'utf8'));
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
  TELEGRAM_BOT_TOKEN: 'MOCK_TOKEN',
  RPC_URL: 'https://devnet.helius-rpc.com/?api-key=8dabc2e1-a043-4c0a-a675-52273c7ac948',
  PYTH_URL: 'https://hermes.pyth.network'
};

const CHAT_ID = 123456789;

// Mock fetch to intercept Telegram sendMessage and route Helius airdrop
const originalFetch = global.fetch;
global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  if (typeof input === 'string' && input.includes('sendMessage')) {
    const body = JSON.parse(init?.body as string);
    console.log(`\n🤖 [BOT REPLY]: ${body.text}`);
    return new Response(JSON.stringify({ ok: true }));
  }
  return originalFetch(input, init);
};

// Helper to simulate a user sending a message
async function sendMsg(text: string) {
  console.log(`\n👤 [USER COMMAND]: ${text}`);
  const update: TelegramUpdate = {
    update_id: Date.now(),
    message: {
      message_id: Date.now(),
      chat: { id: CHAT_ID, type: 'private' },
      text,
    }
  };
  await handleUpdate(mockEnv, update);
  // Wait a moment for bot to process
  await new Promise(r => setTimeout(r, 1000));
}

async function runSimulation() {
  console.log('🚀 Starting Bot Simulation...');

  // 1. Create Wallet
  await sendMsg('/create_wallet');
  await sendMsg('mypassword123'); // Set password

  // 2. Fund Wallet on Devnet
  console.log('\n⏳ Requesting Devnet Airdrop...');
  const kv = new MockKVNamespace();
  // We need to bypass and get the pubkey from SDK localstore
  // wait actually we can just read the kv store manually
  const walletsStr = await kv.get(`user:${CHAT_ID}:wallets`);
  if (!walletsStr) throw new Error('Wallet not created properly');
  const wallets = JSON.parse(walletsStr);
  const walletPubkey = wallets[0].publicKey;
  console.log(`Funding wallet: ${walletPubkey}`);
  
  const conn = new Connection(mockEnv.RPC_URL);
  try {
    const airdropSig = await conn.requestAirdrop(new PublicKey(walletPubkey), 2 * 1_000_000_000);
    await conn.confirmTransaction(airdropSig);
    console.log(`✅ Airdrop successful!`);
  } catch (e: any) {
    console.log(`⚠️ Airdrop failed (Devnet faucet limit?): ${e.message}`);
  }

  // 3. Create Agent
  await sendMsg('/create_agent');
  await sendMsg('SimBot_Aggressive'); // Name
  await sendMsg('AGGRESSIVE'); // Strategy
  await sendMsg('1'); // Select wallet 1
  await sendMsg('mypassword123'); // Password to verify
  
  // Get Agent ID
  const agentsStr = await kv.get(`user:${CHAT_ID}:agents`);
  const agents = JSON.parse(agentsStr!);
  const agentId = agents[0].id;

  // 4. Run Agent
  await sendMsg(`/run ${agentId}`);
  await sendMsg('mypassword123');

  // Turn on watch mode
  await sendMsg(`/watch`);

  // 5. Tick Loop
  console.log('\n⏱️ Running 5 Ticks to simulate market movement (5 seconds apart)...');
  for (let i = 1; i <= 5; i++) {
    console.log(`\n--- Tick ${i} ---`);
    await runAgentTicks(mockEnv, { token: mockEnv.TELEGRAM_BOT_TOKEN, chatId: CHAT_ID });
    await new Promise(r => setTimeout(r, 5000));
  }

  // 6. Check PnL
  await sendMsg(`/pnl`);
  
  console.log('\n🏁 Simulation Complete!');
  process.exit(0);
}

runSimulation();
