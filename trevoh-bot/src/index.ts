import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import { 
  AdvancedAggressiveStrategy, AdvancedConservativeStrategy,
  Strategy, StrategyContext, AgentConfig,
  TransactionLog, Store,
  RaydiumClient, JupiterClient, KaminoClient, PythClient,
} from 'trevoh-sdk';
import { BotConfig } from './bot-config';

// ─── Environment ─────────────────────────────────────────────────────────────

export interface Env {
  TREVOH_KV: KVNamespace;
  TELEGRAM_BOT_TOKEN: string;
  RPC_URL: string;
  PYTH_URL: string;
}

// ─── Cloudflare KV Store Adapter ─────────────────────────────────────────────
// Implements the same save/load/delete interface as LocalStore (trevoh-sdk)
// so encrypted wallet data is stored identically, just in KV instead of a file.

class CloudflareKVStore {
  constructor(private kv: KVNamespace, private prefix: string = '') {}

  async save(key: string, value: unknown): Promise<void> {
    await this.kv.put(`${this.prefix}${key}`, JSON.stringify(value));
  }

  async load(key: string): Promise<unknown> {
    const raw = await this.kv.get(`${this.prefix}${key}`);
    return raw ? JSON.parse(raw) : null;
  }

  async delete(key: string): Promise<void> {
    await this.kv.delete(`${this.prefix}${key}`);
  }
}

// ─── Encryption (Web Crypto — mirrors EncryptionService from SDK) ─────────────

async function encrypt(data: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const keyMaterial = await crypto.subtle.importKey(
    'raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']
  );
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-512' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(data));
  const buf = new Uint8Array(encrypted);

  return JSON.stringify({
    salt: toHex(salt),
    iv: toHex(iv),
    data: toHex(buf),
  });
}

async function decrypt(payload: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const { salt, iv, data } = JSON.parse(payload);

  const keyMaterial = await crypto.subtle.importKey(
    'raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']
  );
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromHex(salt), iterations: 100000, hash: 'SHA-512' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromHex(iv) },
    key,
    fromHex(data)
  );
  return new TextDecoder().decode(decrypted);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}
function fromHex(hex: string): Uint8Array {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) arr[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  return arr;
}

// ─── Telegram Helpers ─────────────────────────────────────────────────────────

const TG_API = (token: string) => `https://api.telegram.org/bot${token}`;

async function sendMessage(
  token: string,
  chatId: number,
  text: string,
  parseMode: 'Markdown' | 'HTML' = 'Markdown'
): Promise<void> {
  await fetch(`${TG_API(token)}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: parseMode }),
  });
}

// ─── Wallet & Agent Types ──────────────────────────────────────────────────────

interface WalletRecord {
  id: string;
  publicKey: string;
  encryptedKey: string;
  createdAt: string;
}

interface AgentRecord {
  id: string;
  name: string;
  strategy: 'AGGRESSIVE' | 'CONSERVATIVE';
  walletId: string;
  status: 'RUNNING' | 'STOPPED';
  createdAt: string;
  encryptedPassword: string; // agent's wallet password, encrypted with a per-user master password
  initialValueUsd?: number; // Starting portfolio value for PnL tracking
}

interface TxRecord {
  signature: string;
  type: string;
  status: string;
  timestamp: string;
}

// ─── Conversation State (multi-turn dialogs) ──────────────────────────────────

interface ConversationState {
  step: string;
  data: Record<string, string>;
}

// ─── Core User Data Helpers ───────────────────────────────────────────────────

function userStore(env: Env, chatId: number): CloudflareKVStore {
  return new CloudflareKVStore(env.TREVOH_KV, `user:${chatId}:`);
}

export async function getWallets(store: CloudflareKVStore): Promise<WalletRecord[]> {
  return (await store.load('wallets') as WalletRecord[]) || [];
}

export async function getAgents(store: CloudflareKVStore): Promise<AgentRecord[]> {
  return (await store.load('agents') as AgentRecord[]) || [];
}

async function getTxs(store: CloudflareKVStore): Promise<TxRecord[]> {
  return (await store.load('transactions') as TxRecord[]) || [];
}

async function saveWallets(store: CloudflareKVStore, wallets: WalletRecord[]): Promise<void> {
  await store.save('wallets', wallets);
}

async function saveAgents(store: CloudflareKVStore, agents: AgentRecord[]): Promise<void> {
  await store.save('agents', agents);
}

async function saveTx(store: CloudflareKVStore, tx: TxRecord): Promise<void> {
  const txs = await getTxs(store);
  txs.push(tx);
  await store.save('transactions', txs.slice(-50)); // keep last 50
}

// ─── Command Handlers ─────────────────────────────────────────────────────────

async function handleStart(token: string, chatId: number): Promise<void> {
  const msg = `
- **Trevoh Agentic Wallet Bot**

Welcome! I am an autonomous DeFi agent that manages wallets and executes strategies on Solana Devnet.

Type /commands to see all available actions.
/export — Export a wallet (JSON)

_Agents run automatically every minute via Cloudflare Cron._
`;
  await sendMessage(token, chatId, msg);
}

async function handleCreateWallet(
  token: string,
  chatId: number,
  store: CloudflareKVStore
): Promise<void> {
  await sendMessage(
    token, chatId,
    '**Wallet Creation**\n\nPlease enter a **password** (minimum 8 characters) to encrypt your private key. Store this safely.'
  );
  await store.save('state', { step: 'AWAITING_WALLET_PASSWORD', data: {} } as ConversationState);
}

async function handleImportWallet(
  token: string,
  chatId: number,
  store: CloudflareKVStore
): Promise<void> {
  await sendMessage(
    token, chatId,
    '**Import Wallet**\n\nPlease provide your Solana **Private Key** (Hex or Base58 format).'
  );
  await store.save('state', { step: 'AWAITING_IMPORT_KEY', data: {} } as ConversationState);
}

async function handleWallets(token: string, chatId: number, store: CloudflareKVStore): Promise<void> {
  const wallets = await getWallets(store);
  if (wallets.length === 0) {
    await sendMessage(token, chatId, 'No active wallets identified. Use `/create_wallet` to begin.');
    return;
  }
  const lines = wallets.map((w, i) =>
    `${i + 1}. \`${w.publicKey}\``
  ).join('\n');
  await sendMessage(token, chatId, `**Active Wallets (${wallets.length})**:\n\n${lines}`);
}

async function handleBalance(
  token: string,
  chatId: number,
  pubkey: string,
  rpcUrl: string
): Promise<void> {
  try {
    const connection = new Connection(rpcUrl, 'confirmed');
    const pk = new PublicKey(pubkey);
    const lamports = await connection.getBalance(pk);
    const sol = (lamports / 1_000_000_000).toFixed(6);

    const tokenAccounts = await connection.getParsedTokenAccountsByOwner(pk, {
      programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
    });

    let tokenLines = '';
    if (tokenAccounts.value.length > 0) {
      tokenLines = '\n\n*SPL Tokens:*\n' + tokenAccounts.value.map(a => {
        const info = a.account.data.parsed.info;
        return `• \`${info.mint.substring(0, 8)}...\`: ${info.tokenAmount.uiAmountString}`;
      }).join('\n');
    }

    await sendMessage(token, chatId, `**Asset Balance**: \`${pubkey}\`\n\n**SOL**: ${sol}${tokenLines}`);
  } catch (e: unknown) {
    await sendMessage(token, chatId, `**[ERROR]** Error fetching balance: ${(e as Error).message}`);
  }
}

async function handleCreateAgent(
  token: string,
  chatId: number,
  store: CloudflareKVStore
): Promise<void> {
  const wallets = await getWallets(store);
  if (wallets.length === 0) {
    await sendMessage(token, chatId, 'A wallet is required to initialize an agent. Use `/create_wallet`.');
    return;
  }
  await sendMessage(token, chatId, '**Agent Initialization**\n\nPlease specify a **name** for this agent (e.g., *SolBot*).');
  await store.save('state', { step: 'AWAITING_AGENT_NAME', data: {} } as ConversationState);
}

async function handleAgents(token: string, chatId: number, store: CloudflareKVStore): Promise<void> {
  const agents = await getAgents(store);
  if (agents.length === 0) {
    await sendMessage(token, chatId, ' No agents found. Use /create\\_agent.');
    return;
  }
  const lines = agents.map(a => {
    const statusIcon = a.status === 'RUNNING' ? '[ACTIVE]' : '[STOPPED]';
    return `${statusIcon} **${a.name}**\nID: \`${a.id}\`\nStrategy: ${a.strategy}\nWallet: \`${a.walletId}\``;
  }).join('\n\n');
  await sendMessage(token, chatId, `**Configured Agents (${agents.length})**:\n\n${lines}`);
}

async function handleRun(
  token: string,
  chatId: number,
  identifier: string,
  store: CloudflareKVStore
): Promise<void> {
  const agents = await getAgents(store);
  const agent = agents.find(a => a.id.startsWith(identifier) || a.name.toLowerCase() === identifier.toLowerCase());
  if (!agent) {
    await sendMessage(token, chatId, `**[ERROR]** Agent \`${identifier}\` not found. Use /agents to see your agents.`);
    return;
  }
  agent.status = 'RUNNING';
  await saveAgents(store, agents);
  await sendMessage(token, chatId, `**[SUCCESS]** Agent *${agent.name}* is now RUNNING.\n\nIt will execute a tick every minute automatically. Use /txs to watch transactions come in.`);
}

async function handleStop(
  token: string,
  chatId: number,
  identifier: string | undefined,
  store: CloudflareKVStore
): Promise<void> {
  const agents = await getAgents(store);
  
  // Kill Switch: No identifier provided, or 'all', halts everything.
  if (!identifier || identifier.toLowerCase() === 'all') {
    let stoppedCount = 0;
    for (const a of agents) {
      if (a.status === 'RUNNING') {
        a.status = 'STOPPED';
        stoppedCount++;
      }
    }
    if (stoppedCount > 0) {
      await saveAgents(store, agents);
      await sendMessage(token, chatId, `🚨 **KILL SWITCH ACTIVATED** 🚨\n\nSuccessfully halted ${stoppedCount} running agents. All autonomous trading has stopped.`);
    } else {
      await sendMessage(token, chatId, `**[INFO]** No active agents to stop.`);
    }
    return;
  }

  const agent = agents.find(a => a.id.startsWith(identifier) || a.name.toLowerCase() === identifier.toLowerCase());
  if (!agent) {
    await sendMessage(token, chatId, `**[ERROR]** Agent \`${identifier}\` not found.`);
    return;
  }
  agent.status = 'STOPPED';
  await saveAgents(store, agents);
  await sendMessage(token, chatId, `⏹ Agent *${agent.name}* has been STOPPED.`);
}

async function handleTxs(token: string, chatId: number, store: CloudflareKVStore): Promise<void> {
  const txs = await getTxs(store);
  if (txs.length === 0) {
    await sendMessage(token, chatId, ' No transactions yet. Start an agent to see activity.');
    return;
  }
  const recent = txs.slice(-10).reverse();
  const lines = recent.map(tx => {
    const date = new Date(tx.timestamp).toLocaleTimeString();
    return `• [${date}] ${tx.type} — ${tx.status}\n  \`${tx.signature.substring(0, 20)}...\``;
  }).join('\n');
  await sendMessage(token, chatId, `**Transaction History (Last ${recent.length})**:\n\n${lines}`);
}

async function handleStatus(token: string, chatId: number, store: CloudflareKVStore): Promise<void> {
  const wallets = await getWallets(store);
  const agents = await getAgents(store);
  const txs = await getTxs(store);
  const running = agents.filter(a => a.status === 'RUNNING').length;
  const lastTick = await store.load('last_cron_tick') as string | null;
  const lastTickMsg = lastTick ? `\n🕒 Last Cron Run: ${new Date(lastTick).toLocaleTimeString()}` : '';
  
  await sendMessage(token, chatId,
    `**System Operational Status**\n\n**Wallets**: ${wallets.length}\n**Agents**: ${agents.length} (${running} active)\n**Transactions**: ${txs.length}\n**Cron Frequency**: 1 minute${lastTickMsg}`
  );
}

async function handleWatch(token: string, chatId: number, store: CloudflareKVStore): Promise<void> {
  const watchMode = await store.load('watchMode') === true;
  await store.save('watchMode', !watchMode);
  const status = !watchMode ? 'ACTIVE (Real-time logs enabled)' : 'INACTIVE (Silent mode)';
  await sendMessage(token, chatId, `**Watch Mode Status**: ${status}`);
}

async function handlePnL(token: string, chatId: number, store: CloudflareKVStore, env: Env): Promise<void> {
  const agents = await getAgents(store);
  if (agents.length === 0) {
    await sendMessage(token, chatId, '**[WARN]** No agents found. PnL requires an active agent.');
    return;
  }

  await sendMessage(token, chatId, '📊 *Calculating Portfolio PnL...*');

  const connection = new Connection(env.RPC_URL, 'confirmed');
  const pythClient = new PythClient(env.PYTH_URL);
  const solPriceData = await pythClient.getLatestPrice(PythClient.SOL_USD_FEED_ID);
  const solPrice = solPriceData?.price || 0;

  let totalReport = `**PnL Report**\n\n`;

  for (const agent of agents) {
    try {
      const pubkey = new PublicKey(agent.walletId);
      const lamports = await connection.getBalance(pubkey);
      const solBalance = lamports / 1_000_000_000;
      
      const tokenAccounts = await connection.getParsedTokenAccountsByOwner(pubkey, {
        programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
      });
      
      let tokensValueUsd = 0;
      for (const ta of tokenAccounts.value) {
        tokensValueUsd += ta.account.data.parsed.info.tokenAmount.uiAmount || 0;
      }

      const currentTotalUsd = (solBalance * solPrice) + tokensValueUsd;
      
      if (!agent.initialValueUsd) {
        agent.initialValueUsd = currentTotalUsd;
        await saveAgents(store, agents);
      }

      const diff = currentTotalUsd - agent.initialValueUsd;
      const pct = agent.initialValueUsd > 0 ? (diff / agent.initialValueUsd) * 100 : 0;
      const symbol = diff > 0 ? '[PROFIT]' : diff < 0 ? '[DRAWDOWN]' : '[NEUTRAL]';
      const status = diff > 0 ? 'Bullish' : diff < 0 ? 'Bearish' : 'Neutral';
      const indicator = diff > 0 ? '+' : '';

      totalReport += `**Agent: ${agent.name}**\n`;
      totalReport += `Current Value: \`$${currentTotalUsd.toFixed(2)}\`\n`;
      totalReport += `Initial Value: \`$${agent.initialValueUsd.toFixed(2)}\`\n`;
      totalReport += `${symbol} PnL: **${indicator}$${diff.toFixed(2)} (${pct.toFixed(2)}%)**\n`;
      totalReport += `Market Condition: *${status}*\n\n`;
    } catch (e: any) {
      totalReport += `**${agent.name}**: Failed to aggregate data.\n\n`;
    }
  }

  await sendMessage(token, chatId, totalReport);
}

async function handleCommands(token: string, chatId: number): Promise<void> {
  const msg = `
**Trevoh Bot Commands**

*Wallet Management*
/create\\_wallet — Create an encrypted wallet
/import\\_wallet — Import a private key
/wallets — List all wallets
/balance \`<addr>\` — Check balances
/export — Export private key

*Agent Control*
/create\\_agent — Create a new agent
/agents — List your agents
/run \`<name/id>\` — Start an agent
/stop — 🚨 Global Kill Switch (Halts everything)
/stop \`<name/id>\` — Stop a specific agent
/set\\_ai\\_key — Configure Groq Key

*Monitoring & UX*
/pnl — Detailed Profit & Loss report
/watch — Toggle real-time "Watch Mode"
/txs — Last 10 transactions
/status — System overview
/poke — Run agent ticks manually
/commands — This list`;
  await sendMessage(token, chatId, msg);
}

async function handlePoke(token: string, chatId: number, env: Env): Promise<void> {
  await sendMessage(token, chatId, '**Manual Execution**: Triggering agent ticks...');
  try {
    await runAgentTicks(env, { token, chatId });
    await sendMessage(token, chatId, '**[SUCCESS]** Tick cycle completed. Use /txs to see updates.');
  } catch (e: any) {
    await sendMessage(token, chatId, `**[ERROR]** Tick cycle failed: ${e.message}`);
  }
}

async function handleExport(token: string, chatId: number, store: CloudflareKVStore): Promise<void> {
  const wallets = await getWallets(store);
  if (wallets.length === 0) {
    await sendMessage(token, chatId, '**[WARN]** No wallets to export. Use /create_wallet.');
    return;
  }
  const walletList = wallets.map((w, i) => `${i + 1}. \`${w.publicKey}\``).join('\n');
  await sendMessage(token, chatId, `**Export Wallet**\n\nPlease select a wallet to export:\n\n${walletList}\n\nReply with the index number.`);
  await store.save('state', { step: 'AWAITING_EXPORT_WALLET', data: {} } as ConversationState);
}

// ─── Multi-Turn Conversation State Handler ────────────────────────────────────

async function handleConversationState(
  token: string,
  chatId: number,
  text: string,
  state: ConversationState,
  store: CloudflareKVStore
): Promise<void> {
  switch (state.step) {

    case 'AWAITING_WALLET_PASSWORD': {
      if (text.length < 8) {
        await sendMessage(token, chatId, '**[WARN]** Password must be at least 8 characters. Please try again:');
        return;
      }
      // Generate keypair
      const keypair = Keypair.generate();
      const secretHex = Buffer.from(keypair.secretKey).toString('hex');
      const encryptedKey = await encrypt(secretHex, text);

      const wallet: WalletRecord = {
        id: keypair.publicKey.toBase58(),
        publicKey: keypair.publicKey.toBase58(),
        encryptedKey,
        createdAt: new Date().toISOString(),
      };

      const wallets = await getWallets(store);
      wallets.push(wallet);
      await saveWallets(store, wallets);
      await store.delete('state');

      await sendMessage(token, chatId,
        `**Wallet Created!**\n\n**Public Key:**\n\`${wallet.publicKey}\`\n\n**Notice**: Your password is required to initialize agents and sign transactions. Store it securely.`
      );
      break;
    }

    case 'AWAITING_AGENT_NAME': {
      await store.save('state', { step: 'AWAITING_AGENT_STRATEGY', data: { name: text } } as ConversationState);
      await sendMessage(token, chatId,
        `Specify a **strategy**:\n\n1. **AGGRESSIVE** — Momentum trading & AI rebalancing\n2. **CONSERVATIVE** — Trend-following DCA & stop-loss\n\nReply with \`AGGRESSIVE\` or \`CONSERVATIVE\`.`
      );
      break;
    }

    case 'AWAITING_AGENT_STRATEGY': {
      const strategy = text.trim().toUpperCase();
      if (strategy !== 'AGGRESSIVE' && strategy !== 'CONSERVATIVE') {
        await sendMessage(token, chatId, '**[WARN]** Invalid strategy. Please reply with `AGGRESSIVE` or `CONSERVATIVE`.');
        return;
      }
      await store.save('state', {
        step: 'AWAITING_AGENT_WALLET',
        data: { ...state.data, strategy }
      } as ConversationState);

      const wallets = await getWallets(store);
      const walletList = wallets.map((w, i) =>
        `${i + 1}. \`${w.publicKey.substring(0, 12)}...\``
      ).join('\n');
      await sendMessage(token, chatId,
        `Which wallet should this agent use?\n\n${walletList}\n\nReply with the *wallet number*.`
      );
      break;
    }

    case 'AWAITING_AGENT_WALLET': {
      const idx = parseInt(text.trim()) - 1;
      const wallets = await getWallets(store);
      if (isNaN(idx) || idx < 0 || idx >= wallets.length) {
        await sendMessage(token, chatId, '**[WARN]** Invalid selection. Please reply with the wallet number.');
        return;
      }
      await store.save('state', {
        step: 'AWAITING_AGENT_PASSWORD',
        data: { ...state.data, walletId: wallets[idx].id }
      } as ConversationState);
      await sendMessage(token, chatId,
        ` Enter the *password* for wallet \`${wallets[idx].publicKey.substring(0, 8)}...\`\n\nThis is needed for the agent to sign transactions.`
      );
      break;
    }

    case 'AWAITING_AGENT_PASSWORD': {
      const { name, strategy, walletId } = state.data;
      // Verify password decrypts the wallet
      const wallets = await getWallets(store);
      const wallet = wallets.find(w => w.id === walletId);
      if (!wallet) {
        await sendMessage(token, chatId, '**[ERROR]** Wallet not found. Starting over.');
        await store.delete('state');
        return;
      }
      try {
        await decrypt(wallet.encryptedKey, text);
      } catch {
        await sendMessage(token, chatId, '**[ERROR]** Incorrect password. Please try again:');
        return;
      }

      // Encrypt the password itself for storage (so the cron can use it)
      // We encrypt it with a deterministic key derived from the chatId — not perfect
      // for production but fine for Devnet
      const encryptedPassword = await encrypt(text, `trevoh-cron-${chatId}`);

      const agent: AgentRecord = {
        id: crypto.randomUUID(),
        name,
        strategy: strategy as 'AGGRESSIVE' | 'CONSERVATIVE',
        walletId,
        status: 'STOPPED',
        createdAt: new Date().toISOString(),
        encryptedPassword,
      };

      const agents = await getAgents(store);
      agents.push(agent);
      await saveAgents(store, agents);
      await store.delete('state');

      await sendMessage(token, chatId,
        `**[SUCCESS]** *Agent Created!*\n\n*Name:* ${agent.name}\n*Strategy:* ${agent.strategy}\n*ID:* \`${agent.id}\`\n\nUse /run \`${agent.id.substring(0, 8)}\` to start it.`
      );
      break;
    }

    case 'AWAITING_AI_KEY_WALLET': {
      const idx = parseInt(text.trim()) - 1;
      const wallets = await getWallets(store);
      if (isNaN(idx) || idx < 0 || idx >= wallets.length) {
        await sendMessage(token, chatId, '**[WARN]** Invalid selection. Please reply with the wallet number.');
        return;
      }
      await store.save('state', {
        step: 'AWAITING_AI_KEY_PASSWORD',
        data: { walletId: wallets[idx].id }
      } as ConversationState);
      await sendMessage(token, chatId,
        `Enter the **password** for wallet \`${wallets[idx].publicKey.substring(0, 8)}...\` to verify ownership and encrypt the key.`
      );
      break;
    }

    case 'AWAITING_AI_KEY_PASSWORD': {
      const { walletId } = state.data;
      const wallets = await getWallets(store);
      const wallet = wallets.find(w => w.id === walletId);
      if (!wallet) {
        await sendMessage(token, chatId, '**[ERROR]** Wallet not found. Starting over.');
        await store.delete('state');
        return;
      }
      try {
        await decrypt(wallet.encryptedKey, text);
        // Ownership verified
        await store.save('state', { step: 'AWAITING_AI_KEY', data: { password: text } } as ConversationState);
        await sendMessage(token, chatId, 'Password verified. Please provide your **Groq API Key** (gsk-...).');
      } catch {
        await sendMessage(token, chatId, '**[ERROR]** Incorrect password. Please try again:');
        return;
      }
      break;
    }

    case 'AWAITING_AI_KEY': {
      const { password } = state.data;
      const encryptedAiKey = await encrypt(text.trim(), password);
      await store.save('groqApiKey', encryptedAiKey);
      await store.delete('state');
      await sendMessage(token, chatId, '**Groq API Key configured successfully.** Agents can now utilize AI features.');
      break;
    }

    case 'AWAITING_EXPORT_WALLET': {
      const idx = parseInt(text.trim()) - 1;
      const wallets = await getWallets(store);
      if (isNaN(idx) || idx < 0 || idx >= wallets.length) {
        await sendMessage(token, chatId, '**[WARN]** Invalid selection. Please reply with the wallet number.');
        return;
      }
      await store.save('state', {
        step: 'AWAITING_EXPORT_PASSWORD',
        data: { walletId: wallets[idx].id }
      } as ConversationState);
      await sendMessage(token, chatId,
        `Enter the **password** for wallet \`${wallets[idx].publicKey}\` to decrypt and export it.`
      );
      break;
    }

    case 'AWAITING_EXPORT_PASSWORD': {
      const { walletId } = state.data;
      const wallets = await getWallets(store);
      const wallet = wallets.find(w => w.id === walletId);
      if (!wallet) {
        await sendMessage(token, chatId, '**[ERROR]** Wallet not found.');
        await store.delete('state');
        return;
      }
      try {
        const secretHex = await decrypt(wallet.encryptedKey, text);
        await store.delete('state');
        await sendMessage(token, chatId,
          `**Wallet Exported**\n\n**Public Key**: \`${wallet.publicKey}\`\n**Private Key (Hex)**: \`${secretHex}\`\n\n**WARNING**: Security breach risk! Delete this message after saving your key.`
        );
      } catch {
        await sendMessage(token, chatId, '**[ERROR]** Incorrect password. Please try again:');
        return;
      }
      break;
    }

    case 'AWAITING_IMPORT_KEY': {
      await store.save('state', {
        step: 'AWAITING_IMPORT_PASSWORD',
        data: { privateKey: text.trim() }
      } as ConversationState);
      await sendMessage(token, chatId,
        'Set a **password** (minimum 8 characters) to encrypt and protect this imported wallet.'
      );
      break;
    }

    case 'AWAITING_IMPORT_PASSWORD': {
      if (text.length < 8) {
        await sendMessage(token, chatId, '**[WARN]** Password must be at least 8 characters. Please try again:');
        return;
      }
      const { privateKey } = state.data;
      try {
        let secretKey: Uint8Array;
        if (privateKey.length >= 87) {
          secretKey = bs58.decode(privateKey);
        } else {
          secretKey = fromHex(privateKey);
        }
        
        const keypair = Keypair.fromSecretKey(secretKey);
        const id = keypair.publicKey.toBase58();
        const encryptedKey = await encrypt(toHex(secretKey), text);
        
        const wallets = await getWallets(store);
        wallets.push({ 
          id, 
          publicKey: id, 
          encryptedKey,
          createdAt: new Date().toISOString()
        });
        await saveWallets(store, wallets);
        
        await store.delete('state');
        await sendMessage(token, chatId, `**Wallet Imported Successfully**\n\nAddress: \`${id}\``);
      } catch (e: any) {
        await sendMessage(token, chatId, `**[ERROR]** Error importing key: ${e.message}. Please check your key and try again.`);
        await store.delete('state');
      }
      break;
    }

    default:
      await store.delete('state');
  }
}

// ─── Cron: Agent Tick Executor ────────────────────────────────────────────────
// Runs every minute. Finds all RUNNING agents across all users and executes one tick.

export async function runAgentTicks(env: Env, logParams?: { token: string, chatId: number }): Promise<void> {
  const connection = new Connection(env.RPC_URL, 'confirmed');
  
  // Shared clients across all ticks in this invocation
  const raydiumClient = new RaydiumClient(connection);
  const jupiterClient = new JupiterClient(connection);
  const kaminoClient = new KaminoClient(connection);
  const pythClient = new PythClient(env.PYTH_URL);

  const allKeys = await env.TREVOH_KV.list({ prefix: 'user:' });
  const chatIds = new Set<string>();
  for (const k of allKeys.keys) {
    const parts = k.name.split(':');
    if (parts.length >= 2) chatIds.add(parts[1]);
  }

  for (const chatIdString of chatIds) {
    const chatId = parseInt(chatIdString);
    const store = userStore(env, chatId);
    const watchMode = await store.load('watchMode') === true;
    
    await store.save('last_cron_tick', new Date().toISOString());
    const agents = await getAgents(store);
    const running = agents.filter(a => a.status === 'RUNNING');
    
    if (running.length === 0) continue;

    const logger = (logParams || watchMode) ? {
      info: (msg: string) => {
        const clean = msg.replace(/\[Strategy:.*\] /, '');
        let prefix = '[INFO]';
        if (clean.includes('Price') || clean.includes('Momentum')) prefix = '[MARKET]';
        if (clean.includes('Buy') || clean.includes('UPWARD')) prefix = '[TRADE]';
        if (clean.includes('Liquidating') || clean.includes('sell')) prefix = '[SELL]';
        if (clean.includes('AI RECOMMENDATION')) prefix = '[AI]';
        if (clean.includes('Standing by')) prefix = '[BRAIN]';
        const targetChat = logParams ? logParams.chatId : chatId;
        const targetToken = logParams ? logParams.token : env.TELEGRAM_BOT_TOKEN;
        sendMessage(targetToken, targetChat, `**${prefix}** ${clean}`).catch(console.error);
      },
      warn: (msg: string) => {
        const clean = msg.replace(/\[Strategy:.*\] /, '');
        const targetChat = logParams ? logParams.chatId : chatId;
        const targetToken = logParams ? logParams.token : env.TELEGRAM_BOT_TOKEN;
        sendMessage(targetToken, targetChat, `**[WARN]** ${clean}`).catch(console.error);
      },
      error: (msg: string) => {
        const clean = msg.replace(/\[Strategy:.*\] /, '');
        const targetChat = logParams ? logParams.chatId : chatId;
        const targetToken = logParams ? logParams.token : env.TELEGRAM_BOT_TOKEN;
        sendMessage(targetToken, targetChat, `**[ERROR]** ${clean}`).catch(console.error);
      }
    } : undefined;

    const transactionLog = new TransactionLog({
      save: async (_k: string, v: any) => {
        await saveTx(store, v);
      },
      load: async (k: string) => (k === 'transactions' ? await getTxs(store) : null),
      delete: async () => {}
    } as any);

    for (const agent of running) {
      if (logParams && logParams.chatId === chatId) {
        await sendMessage(logParams.token, logParams.chatId, `🔍 *Ticking agent:* ${agent.name}...`);
      }

      try {
        const password = await decrypt(agent.encryptedPassword, `trevoh-cron-${chatId}`);
        const wallets = await getWallets(store);
        const wallet = wallets.find(w => w.id === agent.walletId);
        if (!wallet) throw new Error('Wallet not found for agent');

        const secretHex = await decrypt(wallet.encryptedKey, password);
        const keypair = Keypair.fromSecretKey(fromHex(secretHex));

        const encryptedAiKey = await store.load('groqApiKey') as string | null;
        let aiApiKey: string | undefined;
        if (encryptedAiKey) {
          try {
            aiApiKey = await decrypt(encryptedAiKey, password);
          } catch (e) {
            console.warn(`[Cron] Could not decrypt AI key for user ${chatId}`);
          }
        }

        const strategy: Strategy = agent.strategy === 'AGGRESSIVE' 
          ? new AdvancedAggressiveStrategy(BotConfig.aggressive) 
          : new AdvancedConservativeStrategy(BotConfig.conservative);

        const context: StrategyContext = {
          walletManager: { 
            getDecryptedKeypair: async () => keypair,
            getBalance: async (walletId: string) => {
              const lamports = await connection.getBalance(new PublicKey(walletId));
              return lamports / 1_000_000_000;
            },
            getTokenBalances: async (walletId: string) => {
              const pk = new PublicKey(walletId);
              const accounts = await connection.getParsedTokenAccountsByOwner(pk, {
                programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
              });
              return accounts.value.map(a => {
                const info = a.account.data.parsed.info;
                return {
                  mint: info.mint,
                  balance: info.tokenAmount.uiAmount || 0,
                  decimals: info.tokenAmount.decimals,
                  uiAmount: info.tokenAmount.uiAmountString
                };
              });
            }
          } as any,
          raydiumClient,
          jupiterClient,
          kaminoClient,
          pythClient,
          transactionLog,
          keypair,
          aiApiKey,
          logger: logger as any,
          store
        };

        const agentConfig: AgentConfig = {
          id: agent.id,
          name: agent.name,
          strategy: agent.strategy,
          walletId: agent.walletId,
          status: agent.status,
          createdAt: new Date(agent.createdAt)
        };

        await strategy.tick(agentConfig, context);

        // Record initial balance if missing (First tick ever)
        if (!agent.initialValueUsd) {
          try {
            const solPriceData = await pythClient.getLatestPrice(PythClient.SOL_USD_FEED_ID);
            const solPrice = solPriceData?.price || 0;
            const lamports = await connection.getBalance(keypair.publicKey);
            const solBalance = lamports / 1_000_000_000;
            // Token accounts for initial value
            const tokenAccounts = await connection.getParsedTokenAccountsByOwner(keypair.publicKey, {
              programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
            });
            let tokensValueUsd = 0;
            for (const ta of tokenAccounts.value) {
              tokensValueUsd += ta.account.data.parsed.info.tokenAmount.uiAmount || 0;
            }
            agent.initialValueUsd = (solBalance * solPrice) + tokensValueUsd;
            await saveAgents(store, agents);
          } catch (e) {
            console.warn(`[Cron] Initial balance fetch failed for ${agent.name}`);
          }
        }

        // Always log a heartbeat so the user knows the bot is active
        await saveTx(store, {
          signature: `HEARTBEAT_${Date.now()}`,
          type: 'HEARTBEAT',
          status: `Active (${agent.strategy})`,
          timestamp: new Date().toISOString(),
        });

        if (logParams && logParams.chatId === chatId) {
          await sendMessage(logParams.token, logParams.chatId, `**[SUCCESS]** **${agent.name}** tick completed.`);
        }

      } catch (e: unknown) {
        console.error(`[Cron] Error ticking agent ${agent.name}: ${(e as Error).message}`);
        if (logParams && logParams.chatId === chatId) {
          await sendMessage(logParams.token, logParams.chatId, `**[ERROR]** **${agent.name}** tick failed: ${(e as Error).message}`);
        }
      }
    }
  }
}

// ─── Main Webhook Handler ─────────────────────────────────────────────────────

export async function handleUpdate(env: Env, update: TelegramUpdate): Promise<void> {
  const msg = update.message;
  if (!msg || !msg.text) return;

  const chatId = msg.chat.id;
  const text = msg.text.trim();
  const token = env.TELEGRAM_BOT_TOKEN;
  const store = userStore(env, chatId);

  // Check for active conversation state
  const state = await store.load('state') as ConversationState | null;
  if (state && !text.startsWith('/')) {
    await handleConversationState(token, chatId, text, state, store);
    return;
  }
  // Clear state if user sends a command mid-conversation
  if (state && text.startsWith('/')) {
    await store.delete('state');
  }

  const [command, ...args] = text.split(' ');

  switch (command.toLowerCase()) {
    case '/start':
      await handleStart(token, chatId);
      break;
    case '/create_wallet':
      await handleCreateWallet(token, chatId, store);
      break;
    case '/import_wallet':
      await handleImportWallet(token, chatId, store);
      break;
    case '/wallets':
      await handleWallets(token, chatId, store);
      break;
    case '/balance':
      if (!args[0]) {
        await sendMessage(token, chatId, 'Usage: /balance `<public_key>`');
      } else {
        await handleBalance(token, chatId, args[0], env.RPC_URL);
      }
      break;
    case '/create_agent':
      await handleCreateAgent(token, chatId, store);
      break;
    case '/agents':
      await handleAgents(token, chatId, store);
      break;
    case '/run':
      if (!args[0]) {
        await sendMessage(token, chatId, 'Usage: /run `<agentId>`');
      } else {
        await handleRun(token, chatId, args[0], store);
      }
      break;
    case '/kill':
    case '/stop':
      await handleStop(token, chatId, args[0], store);
      break;
    case '/txs':
      await handleTxs(token, chatId, store);
      break;
    case '/watch':
      await handleWatch(token, chatId, store);
      break;
    case '/pnl':
      await handlePnL(token, chatId, store, env);
      break;
    case '/status':
      await handleStatus(token, chatId, store);
      break;
    case '/commands':
      await handleCommands(token, chatId);
      break;
    case '/export':
      await handleExport(token, chatId, store);
      break;
    case '/poke':
      await handlePoke(token, chatId, env);
      break;
    case '/set_ai_key':
      const wallets = await getWallets(store);
      if (wallets.length === 0) {
        await sendMessage(token, chatId, '**[WARN]** A wallet is required to encrypt your AI key. Use `/create_wallet`.');
      } else {
        const walletList = wallets.map((w, i) => `${i + 1}. \`${w.publicKey.substring(0, 12)}...\``).join('\n');
        await sendMessage(token, chatId, `**Configure Groq API Key**\n\nPlease select the wallet to use for key encryption:\n\n${walletList}\n\nReply with the index number.`);
        await store.save('state', { step: 'AWAITING_AI_KEY_WALLET', data: {} } as ConversationState);
      }
      break;
    default:
      await sendMessage(token, chatId, '❓ Unknown command. Type /start to see all commands.');
  }
}

// ─── Telegram Types ───────────────────────────────────────────────────────────

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { id: number; first_name: string };
    text?: string;
  };
}

// ─── Worker Exports ───────────────────────────────────────────────────────────

export default {
  // Telegram Webhook
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') {
      return new Response('Trevoh Bot is operational.', { status: 200 });
    }
    try {
      const update = await request.json() as TelegramUpdate;
      await handleUpdate(env, update);
    } catch (e: unknown) {
      console.error('[Worker] Error handling update:', (e as Error).message);
    }
    return new Response('OK', { status: 200 });
  },

  // Cron Trigger — fires every minute
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    console.log('[Cron] Running agent ticks...');
    ctx.waitUntil(runAgentTicks(env).then(() => console.log('[Cron] Done.')));
  },
};
