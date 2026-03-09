# Trevoh: Architecture Deep Dive

This document covers how Trevoh works under the hood, the design decisions behind the wallet system, how the agents make decisions, and the security model that keeps private keys safe during autonomous operation.

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Wallet Design and Architecture](#2-wallet-design-and-architecture)
3. [Agent Decision-Making](#3-agent-decision-making)
4. [Security and Threat Model](#4-security-and-threat-model)
5. [Multi-Agent Scalability](#5-multi-agent-scalability)
6. [Protocol Integrations](#6-protocol-integrations)
7. [Devnet Verification](#7-devnet-verification)

---

## 1. System Overview

Trevoh is built around a single core idea: an AI agent should be able to hold, manage, and deploy capital on Solana without a human needing to sign or approve anything. To make that work reliably, the system is split into three distinct layers that stay clearly separated from each other.

```
+----------------------------------------------------------+
|                      trevoh-cli / trevoh-bot             |
|               (user interface and entry points)          |
+----------------------------------------------------------+
                            |
                            v
+----------------------------------------------------------+
|                       trevoh-sdk                          |
|                                                          |
|   WalletManager    AgentOrchestrator    ReasoningEngine  |
|   (key mgmt)       (lifecycle mgmt)    (LLM decisions)  |
|                           |                              |
|                    AgentExecutor                         |
|               (per-agent runtime loop)                   |
+----------------------------------------------------------+
                            |
          +-----------------+------------------+
          |                 |                  |
          v                 v                  v
    RaydiumClient    KaminoClient         PythClient
    (swaps, pools)   (lending/staking)   (price oracles)
          |
          v
    JupiterClient
    (route discovery)
```

The CLI and bot layer are thin wrappers over the SDK. They handle user input, authentication prompts, and displaying logs. The SDK contains all the actual business logic. Protocol clients are standalone modules that the SDK calls out to, keeping the agent code clean and testable.

---

## 2. Wallet Design and Architecture

### Key Generation

Every wallet is generated using Solana's native Ed25519 curve via `@solana/web3.js`. The raw `Keypair.generate()` call produces a 64-byte secret key. Trevoh never derives wallets from a mnemonic phrase because agents do not need recovery in the traditional sense, they need key isolation and secure storage.

```
Keypair.generate()
  --> secretKey (Uint8Array, 64 bytes)
  --> publicKey (base58 string, stored as walletId)
```

### Encryption at Rest

The private key is encrypted immediately upon creation and never written to disk in plaintext. The encryption scheme used is **AES-256-GCM**, which is an authenticated encryption algorithm. This means on top of keeping the key confidential, it also detects if the ciphertext has been tampered with.

```
secretKey
  --> PBKDF2(password, salt, 310000 iterations, sha256)  -->  derivedKey (32 bytes)
  --> AES-256-GCM encrypt(secretKey, derivedKey, iv)
  --> store: { ciphertext, iv, salt, authTag, publicKey }
```

The iteration count on PBKDF2 (310,000) is aligned with OWASP's current recommendation for SHA-256 based key derivation. This makes brute-force attacks against the encrypted store extremely slow.

The final on-disk entry in `.trevoh-store.json` looks like this:

```json
{
  "id": "7X9mKp...",
  "publicKey": "7X9mKp...",
  "encryptedKey": "<base64 ciphertext>",
  "iv": "<base64>",
  "salt": "<base64>",
  "authTag": "<base64>"
}
```

The raw private key never appears in this file.

### In-Memory Lifecycle

When an agent starts, `WalletManager.getDecryptedKeypair(walletId, password)` decrypts the key and returns a live `Keypair` object. This keypair lives in the `AgentExecutor`'s memory for the duration of the agent's run. If the agent is stopped, the executor is garbage collected and the keypair is gone from memory.

```
Agent start
    |
    v
WalletManager.getDecryptedKeypair()
    |
    v
Keypair in RAM (AgentExecutor scope only)
    |
    v
Agent stop / crash
    |
    v
GC'd -- key no longer in memory
```

The strategy code never receives the `Keypair` directly. It receives a `StrategyContext` object that contains the wallet manager, which only exposes `getBalance` and `getTokenBalances`. The keypair is passed separately to the executor and only used at the moment of signing a transaction.

---

## 3. Agent Decision-Making

Each agent runs a continuous tick loop, with the interval configurable (default: 30 seconds). On every tick, the agent goes through a fixed sequence of steps:

```
Tick Start
    |
    v
[1] Load persisted state (pool ID, last price, peak value, entry cost)
    |
    v
[2] Check META-AWARENESS halt flag -- if halted, exit early
    |
    v
[3] Fetch SOL balance + SPL token balances via WalletManager
    |
    v
[4] Fetch SOL/USD price from Pyth oracle
    |
    v
[5] Confidence check on Pyth data (confidence/price ratio must be < 2%)
    |
    v
[6] Update peak portfolio value tracker
    |
    +-- Portfolio drawdown > 15%? --> Halt agent, log SYSTEM_HALT tx
    |
    v
[7] Calculate price momentum (% change since last tick)
    |
    +-- Momentum > BUY threshold?  --> Execute breakout buy on Raydium
    +-- Momentum < SELL threshold? --> Check profitability gate, then sell
    +-- Momentum neutral?          --> Ask ReasoningEngine for idle capital decision
    |
    v
[8] Save state for next tick
```

### Momentum Trading (Scripted Layer)

The scripted layer handles the fast path: clear buy and sell signals based on price movement between ticks. The thresholds are configurable per strategy.

For the aggressive strategy:
- A positive momentum spike above the configured threshold triggers a breakout buy. The position size is capped at a percentage of the SOL balance, with 0.05 SOL always held back for gas.
- A negative momentum dip triggers a sell, but only if the estimated SOL output from the sale exceeds the original entry cost plus a 0.02 SOL profit buffer. If the math does not work out, the agent holds.

This profitability gate prevents the most common failure mode in small-cap trading bots: selling at a loss just because a sell signal fired.

### AI Reasoning Engine (Idle Capital Layer)

When momentum is neutral, the agent does not just sit idle. It passes the current market context to the `ReasoningEngine`, which calls Groq's Llama 3.3 70B model with a structured prompt:

```
System:  You are an autonomous Solana trading agent.
         Analyze market data and return a JSON decision.
         { action, protocol, params, constraints, reasoning }

User:    { prices: {SOL: 142.50}, balances: {SOL: 1.2, USDC: 0.0}, timestamp: ... }
```

The model returns a JSON object with a specific action (`BUY`, `SELL`, `STAKE`, `WAIT`) and the parameters needed to execute it. The executor validates the response structure before acting on it.

If the Groq call fails for any reason (rate limit, network issue, missing API key), the system falls back to a deterministic simulation that applies simple rebalancing rules. The agent keeps running regardless.

```
ReasoningEngine.analyze()
    |
    +-- Groq available? --> performAnalysis() via Groq API
    |                            |
    |                       parse JSON, validate, return
    |
    +-- Groq failed?    --> simulateReasoning()
                                 |
                            Simple rule-based fallback
                            (rebalance SOL <-> USDC)
```

### Decision Constraints

Every decision from the reasoning engine carries a `DecisionConstraint` block with a `timestamp` and `expirationMs` field. If the decision is stale (e.g., the tick ran long), the executor can detect this and skip execution. This prevents the agent from acting on market conditions that no longer exist.

---

## 4. Security and Threat Model

### Assets and Trust Boundaries

| Asset | Where It Lives | Who Can Access |
|:---|:---|:---|
| Private key (plaintext) | RAM only, during agent runtime | AgentExecutor only |
| Private key (encrypted) | `.trevoh-store.json` on disk | Requires password |
| Password | User input / env var | Never stored |
| Public key | `.trevoh-store.json` | Anyone (it is public) |

### Threat Model

**Threat 1: Stolen store file**

If an attacker copies `.trevoh-store.json`, they get ciphertext, IV, salt, and auth tag. Without the password, they cannot decrypt the key. The PBKDF2 derivation with 310,000 iterations makes dictionary attacks very slow on modern hardware.

Mitigation: AES-256-GCM + PBKDF2 (310k iterations, SHA-256).

**Threat 2: Memory dump of a running agent**

A process memory dump during agent execution would expose the decrypted keypair.

Mitigation: This is a known tradeoff for all hot-wallet systems. The attack surface is limited to the period when the agent is actively running. The `AgentExecutor` holds the keypair in closure scope, not in any global or exported variable, reducing the footprint.

**Threat 3: Malicious strategy code**

A strategy could be written to exfiltrate funds.

Mitigation: The strategy only receives a `StrategyContext`. It does not get the raw `Keypair`. Transaction signing happens inside the protocol clients (Raydium, Kamino), which are called with specific mint addresses and amounts. A rogue strategy cannot issue an arbitrary `transfer()` to an attacker's wallet without explicitly implementing that in the swap call path.

**Threat 4: Stale or manipulated oracle data**

If the Pyth oracle returns a stale or low-confidence price, the agent could execute trades at a bad price.

Mitigation: Every tick checks the `confidence/price` ratio from Pyth. If the confidence interval is wider than 2% of the reported price, the tick is skipped entirely.

**Threat 5: Runaway losses**

The agent could keep trading during a sustained market downturn and lose most of its capital.

Mitigation: The meta-awareness system tracks the peak portfolio value since the agent started. If the current value drops more than 15% below peak, the agent sets an `isHalted` flag, persists it to the store, and stops executing trades. The only way to resume is a manual restart by the operator.

### What This Is Not

Trevoh is a devnet prototype. The key management is appropriate for that scope. For a production system managing significant capital, additional layers would be needed: hardware security modules (HSMs) for key storage, transaction allow-lists, multi-signature schemes for large transfers, and audit logging sent off-device.

---

## 5. Multi-Agent Scalability

The `AgentOrchestrator` manages a `Map<string, AgentConfig>` and a separate `Map<string, AgentExecutor>`. Each agent gets its own executor running its own independent tick loop.

```
AgentOrchestrator
    |
    +-- agents Map
    |     +-- agent_001 (AGGRESSIVE, wallet A, RUNNING)
    |     +-- agent_002 (CONSERVATIVE, wallet B, STOPPED)
    |     +-- agent_003 (AGGRESSIVE, wallet C, RUNNING)
    |
    +-- executors Map
          +-- agent_001 --> AgentExecutor (setInterval, 30s)
          +-- agent_003 --> AgentExecutor (setInterval, 60s)
```

Each executor is fully independent. They do not share state, do not share keypairs, and do not coordinate. An agent crash or halt in one executor has no effect on others.

The state for each running strategy is persisted in the local store under a key namespaced by agent ID, for example `state_Advanced Aggressive_agent_001`. This means agents survive process restarts. When an agent is restarted, it loads its previous price tracking, pool selection, and peak portfolio value from the store and continues where it left off.

---

## 6. Protocol Integrations

### Raydium (Swaps)

Trevoh uses Raydium's CLMM (Concentrated Liquidity Market Maker) pools for swaps. On startup, the strategy queries the Raydium API to find the highest-TVL SOL pool dynamically. There are no hardcoded pool IDs in the production path (only a fallback for devnet RPC instability).

The swap call builds a versioned Solana transaction, adds compute budget instructions, and signs with the agent's keypair before submitting.

### Pyth Network (Prices)

Price data comes from the Pyth Hermes API, which provides a JSON endpoint for the latest price updates. The feed ID for SOL/USD is hardcoded as a known constant (`SOL_USD_FEED_ID`). Every price is checked for confidence before use.

### Kamino (Lending)

The Kamino client supports supply, withdraw, borrow, and repay operations. The AI reasoning engine can direct the agent to supply idle capital to a Kamino lending market to earn yield while waiting for a trading signal.

### Jupiter (Route Discovery)

Jupiter's v6 API is used for quote discovery, particularly when the best execution route for a swap is unclear. The Raydium client is used for direct pool swaps; Jupiter is available as an alternative route.

---

## 7. Devnet Verification

The prototype was tested and verified on Solana Devnet. Below are confirmed on-chain activities:

| Action | Details |
|:---|:---|
| Autonomous SOL swap | Swapped devnet SOL for TTDG token autonomously, no manual signing |
| Transaction confirmed | `3o3fmbXv7B7zcbxjZXEahp9WotnbiasMkmDB1wXp3GpeMzHf6vyszhG8KY7wXbxDNMBWkcuek4WJiNaJCDPFAEjg` |
| SPL balance fetching | Agent correctly read both native SOL and SPL token balances each tick |
| State persistence | Agent resumed correctly after process restart with saved pool/price state |
| Meta-awareness halt | Halt triggered and persisted correctly on simulated drawdown scenario |

The agent ran continuously for multiple cycles without manual interaction. All transaction signing happened inside the executor with no human-in-the-loop.
