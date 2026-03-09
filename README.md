# Trevoh Agentic Wallet

An autonomous AI agent wallet for Solana. Agents create wallets, sign transactions, and execute DeFi strategies on Solana Devnet without any manual input after initial setup.

Built for the Trevoh Bounty. Full architecture writeup is in [`documents/DEEP_DIVE.md`](./DEEP_DIVE.md).

---

## What It Does

- Programmatically creates wallets with encrypted private key storage (AES-256-GCM)
- Runs persistent AI agents that execute trading strategies using real-time Pyth price feeds
- Interacts autonomously with Raydium (swaps), Kamino (lending), and Jupiter (routing)
- Supports multiple independent agents, each with their own wallet and strategy
- Includes a kill switch and drawdown-based auto-halt for capital protection
- Ships with a full CLI for monitoring and control

---

## Quick Start

You can be up and running in under 5 minutes with the CLI.

### Prerequisites

- Node.js 18 or higher
- A Groq API key (free at [console.groq.com](https://console.groq.com)) for AI reasoning
- Some devnet SOL (use `solana airdrop 2 <your-wallet-pubkey> --url devnet`)

### Step 1: Install and Build

```bash
# From the repo root
cd trevoh-sdk && npm install && npm run build && cd ..
cd trevoh-cli && npm install && npx tsc && cd ..
```

### Step 2: Set Environment Variables

Create a `.env` file inside `trevoh-cli/` (copy from the example):

```bash
cp trevoh-cli/.env.example trevoh-cli/.env
```

Then fill in your values:

```env
# Required: Solana RPC endpoint (use a devnet RPC)
SOLANA_RPC_URL=https://api.devnet.solana.com

# Optional: Groq API key for LLM-powered decisions
# Without this, the agent falls back to rule-based simulation
GROQ_API_KEY=gsk_...
```

### Step 3: Create a Wallet

```bash
cd trevoh-cli

# Create a new encrypted wallet
node bin/run.js wallet create -p mypassword

# The command will print your wallet's public key (your wallet ID)
# Example output:
# Wallet created: 7X9mKpAbCdEfGhIjKlMnOpQrStUvWxYz (save this!)

# List all wallets
node bin/run.js wallet list
```

Fund your wallet with devnet SOL:

```bash
solana airdrop 2 <YOUR_WALLET_PUBLIC_KEY> --url devnet
```

### Step 4: Create and Start an Agent

```bash
# Create an agent with the AGGRESSIVE momentum strategy
node bin/run.js agent create -n "MyBot" -s "AGGRESSIVE"

# The agent ID will be printed. Assign your wallet to it:
node bin/run.js agent assign-wallet <AGENT_ID> <WALLET_PUBLIC_KEY>

# Start the agent (it will run autonomously from here)
node bin/run.js agent start <AGENT_ID> -p mypassword
```

The agent will begin logging its decisions every tick. You will see price fetches, momentum calculations, and trade executions in real time.

### Step 5: Monitor and Stop

```bash
# List all agents and their status
node bin/run.js agent list

# Stop an agent immediately (kill switch)
node bin/run.js agent stop <AGENT_ID>
```

---

## Project Structure

```
trevoh/
├── trevoh-sdk/          # Core library (wallet, agents, protocol clients)
│   └── src/
│       ├── wallet/      # Key generation, encryption, balance fetching
│       ├── agents/      # Orchestrator, executor, strategies, reasoning engine
│       ├── protocols/   # Raydium, Kamino, Jupiter, Pyth clients
│       └── storage/     # Local JSON store and transaction log
│
├── trevoh-cli/          # Command-line interface
│   └── src/
│       └── commands/    # wallet, agent, status commands
│
├── trevoh-bot/          # Cloudflare Worker deployment (alternative to CLI)
│
└── documents/
    ├── README.md        # This file
    ├── DEEP_DIVE.md     # Full architecture and security writeup
    └── SKILLS.md        # Agent capability reference
```

---

## Available Strategies

| Strategy | Description | Best For |
|:---|:---|:---|
| `AGGRESSIVE` | Momentum trading. Buys on upward price spikes, sells on reversals, uses AI for idle capital. | Active markets with clear trends |
| `CONSERVATIVE` | DCA-based accumulation with slower tick intervals and tighter risk limits. | Volatile markets where preservation matters |

---

## Protocol Support

| Protocol | What the Agent Uses It For | Network |
|:---|:---|:---|
| Raydium (CLMM) | Token swaps with dynamic pool discovery | Devnet / Mainnet |
| Kamino | Supply and withdraw for yield on idle capital | Devnet / Mainnet |
| Jupiter v6 | Swap route discovery and execution | Devnet / Mainnet |
| Pyth (Hermes) | Real-time SOL/USD price feeds with confidence checks | Devnet / Mainnet |

---

## Key Design Decisions

**Private keys are never stored in plaintext.** Every wallet is encrypted with AES-256-GCM before being written to disk. The password is derived through PBKDF2 (310,000 iterations). The plaintext key only exists in RAM while the agent is actively running.

**The wallet logic is isolated from strategy logic.** Strategies receive a `StrategyContext`, not the raw keypair. This means a strategy cannot arbitrarily drain funds to an attacker's address without explicitly being written to do so.

**The agent halts itself on drawdown.** If the portfolio value drops 15% below its peak since the last start, the agent sets a persistent halt flag and stops trading. A human has to manually restart it.

**Oracle data is validated before use.** If the Pyth confidence interval is wider than 2% of the reported price, the tick is skipped. The agent will not trade on unreliable price data.

---

## Bounty Requirements Checklist

- [x] Agentic wallet with programmatic creation
- [x] Automated transaction signing (no manual input after start)
- [x] Holds SOL and SPL tokens
- [x] Interacts with real devnet protocols (Raydium, Kamino, Pyth)
- [x] Deep dive writeup covering wallet design, security, and agent logic
- [x] Open-source code with clear setup instructions
- [x] `SKILLS.md` included
- [x] Working prototype on Devnet (verified with on-chain transaction)
- [x] CLI for observing agent wallet actions

---

## Security Notes

Key storage and encryption details are covered in depth in [`documents/DEEP_DIVE.md`](./DEEP_DIVE.md). In short:

- Private keys are encrypted with AES-256-GCM before any disk write
- The password is never stored anywhere
- The decrypted keypair only lives in memory during an active agent session
- The strategy code never has direct access to the private key

**This is a devnet prototype.** Do not use it to manage real mainnet funds without adding additional security layers (HSM, multisig, transaction allow-lists).
