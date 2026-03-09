import { AgentConfig } from './types';
import { WalletManager } from '../wallet/manager';
import { RaydiumClient } from '../protocols/raydium/client';
import { TransactionLog } from '../storage/transaction-log';
import { PythClient } from '../protocols/pyth/client';
import { Keypair, PublicKey } from '@solana/web3.js';
import { JupiterClient } from '../protocols/jupiter/client';
import { KaminoClient } from '../protocols/kamino/client';

import { Store } from '../storage/store';

export interface Logger {
  info: (msg: string) => void;
  warn?: (msg: string) => void;
  error?: (msg: string) => void;
}

export interface StrategyContext {
  walletManager: WalletManager;
  raydiumClient: RaydiumClient;
  jupiterClient: JupiterClient;
  kaminoClient: KaminoClient;
  pythClient: PythClient;
  transactionLog: TransactionLog;
  store: Store;
  keypair: Keypair;
  aiApiKey?: string;
  logger?: Logger;
}

/**
 * Constraints returned by the LLM to prevent stale trade execution.
 */
export interface DecisionConstraint {
  maxPrice?: number;
  minPrice?: number;
  minYield?: number;
  maxSlippageBps?: number;
  expirationMs?: number;
  timestamp: number;
}

export interface MarketContext {
  prices: Record<string, number>;
  yields: Record<string, number>;
  balances: Record<string, number>;
  timestamp: number;
}

export interface Strategy {
  name: string;
  description: string;
  tick(agent: AgentConfig, context: StrategyContext): Promise<void>;
}

export class BalanceMonitorStrategy implements Strategy {
  name = 'Balance Monitor';
  description = 'Observes and logs SOL and token balances periodically.';

  async tick(agent: AgentConfig, context: StrategyContext): Promise<void> {
    const solBalance = await context.walletManager.getBalance(agent.walletId!);
    const tokenBalances = await context.walletManager.getTokenBalances(agent.walletId!);
    
    const msg = `[Strategy:${this.name}] Agent ${agent.name} Balance: ${solBalance} SOL, Tokens: ${tokenBalances.length}`;
    if (context.logger) context.logger.info(msg);
    else console.log(msg);
  }
}

export class BasicDCAStrategy implements Strategy {
  name = 'Basic DCA';
  description = 'Swaps 0.01 SOL for a target token if SOL balance is above 1.1 SOL.';

  private readonly SOL_MINT = 'So11111111111111111111111111111111111111112';
  private targetMint: string | null = null;
  private poolId: string | null = null;

  private async ensureInitialized(context: StrategyContext): Promise<boolean> {
    if (this.targetMint && this.poolId) return true;

    console.log(`[Strategy:${this.name}] Initializing dynamic pool selection...`);
    const pools = await context.raydiumClient.getPools();
    
    // Find a pool that pairs SOL with something else
    const solPool = pools.find(p => 
      (p.mintA?.address === this.SOL_MINT || p.mintB?.address === this.SOL_MINT) &&
      p.tvl > 100 // Minimal liquidity filter
    );

    if (solPool) {
      this.poolId = solPool.id;
      this.targetMint = solPool.mintA?.address === this.SOL_MINT ? solPool.mintB?.address : solPool.mintA?.address;
      console.log(`[Strategy:${this.name}] Selected Pool: ${this.poolId}, Target Token: ${this.targetMint}`);
      return true;
    }

    console.error(`[Strategy:${this.name}] Could not find a suitable SOL pool on Raydium.`);
    return false;
  }

  async tick(agent: AgentConfig, context: StrategyContext): Promise<void> {
    if (!(await this.ensureInitialized(context))) return;

    const balance = await context.walletManager.getBalance(agent.walletId!);
    const log = context.logger || { info: console.log, error: console.error };
    
    if (balance > 1.1) {
      log.info(`[Strategy:${this.name}] Balance ${balance} SOL > 1.1. Executing DCA swap to ${this.targetMint}...`);
      try {
        const result = await context.raydiumClient.swap(
          context.keypair,
          this.poolId!,
          new PublicKey(this.SOL_MINT),
          new PublicKey(this.targetMint!),
          '10000000', // 0.01 SOL
          '0'         // minAmountOut (relaxed for test)
        );

        await context.transactionLog.add({
          signature: result.signature,
          agentId: agent.id,
          walletId: agent.walletId!,
          type: 'STRATEGY_DCA_SWAP',
          status: 'CONFIRMED',
          timestamp: new Date()
        });

        log.info(`[Strategy:${this.name}] Swap executed: ${result.signature}`);
      } catch (e: any) {
        log.error?.(`[Strategy:${this.name}] Swap failed: ${e.message}`);
      }
    } else {
      log.info(`[Strategy:${this.name}] Balance ${balance} SOL <= 1.1. Skipping tick.`);
    }
  }
}
