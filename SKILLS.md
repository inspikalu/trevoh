# Trevoh Agent Wallet Skills

This file defines the capabilities and interfaces for AI agents interacting with the Trevoh SDK and CLI.

## Core Capabilities

### 1. Wallet Management
- **Create Secure Wallets**: Programmatic generation of Solana Keypairs with AES-256-GCM encryption.
- **Balance Monitoring**: Fetch SOL and SPL token balances natively.
- **Transaction Signing**: Protocol-agnostic signing of versioned transactions.

### 2. Autonomous Execution
- **Strategy Engine**: Modular interface for defining agent behavior (e.g., DCA, Rebalancing).
- **Background Loop**: Continuous execution loop for persistent agents.
- **Automated Logging**: Full traceability of all autonomous actions via persistent storage.

### 3. Protocol Integrations
- **Raydium (Devnet/Mainnet)**: Swap tokens, manage liquidity.
- **Kamino (Devnet/Mainnet)**: Supply, withdraw, borrow, and repay for yield optimization.
- **Jupiter (Devnet/Mainnet)**: Integrated swap quote and execution engine.
- **Pyth (Devnet/Mainnet)**: Real-time price oracles for safety checks.
- **Groq/Llama 3.3**: Advanced strategic reasoning and decision logic.

## Agent Instructions

To use Trevoh, an agent should:
1. Initialize a `WalletManager` with a `LocalStore`.
2. Register an agent via `AgentOrchestrator`.
3. Link a wallet to the agent.
4. Assign a `Strategy` (e.g., `LLMReasoningStrategy`).
5. Call `.startAgent(id, strategy, ..., aiApiKey)` providing the LLM credentials.

### Security Guarantee
A Trevoh Agent never exposes private keys in plaintext. keys are provided by the client layer (CLI/App) and passed directly to the orchestration engine.
