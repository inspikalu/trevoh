import { AgentConfig } from './types';
import { Strategy, StrategyContext } from './strategy';
import { WalletManager } from '../wallet/manager';
import { RaydiumClient } from '../protocols/raydium/client';
import { JupiterClient } from '../protocols/jupiter/client';
import { KaminoClient } from '../protocols/kamino/client';
import { TransactionLog } from '../storage/transaction-log';
import { Keypair } from '@solana/web3.js';
import { EventEmitter } from '../events/emitter';

import { PythClient } from '../protocols/pyth/client';
import { Store } from '../storage/store';

export class AgentExecutor {
  private agent: AgentConfig;
  private strategy: Strategy;
  private context: StrategyContext;
  private events: EventEmitter;
  private interval: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;
  private isTickRunning: boolean = false; // Concurrent tick guard

  constructor(
    agent: AgentConfig, 
    strategy: Strategy, 
    keypair: Keypair,
    walletManager: WalletManager,
    raydiumClient: RaydiumClient,
    jupiterClient: JupiterClient,
    kaminoClient: KaminoClient,
    pythClient: PythClient,
    transactionLog: TransactionLog,
    store: Store,
    events: EventEmitter,
    aiApiKey?: string
  ) {
    this.agent = agent;
    this.strategy = strategy;
    this.events = events;
    this.context = {
      walletManager,
      raydiumClient,
      jupiterClient,
      kaminoClient,
      pythClient,
      transactionLog,
      store,
      keypair,
      aiApiKey
    };
  }

  start(intervalMs: number = 5000): void {
    if (this.isRunning) return;
    this.isRunning = true;
    
    console.log(`[Executor] Starting agent ${this.agent.name} with strategy ${this.strategy.name}...`);
    
    // Initial tick
    this.tick();
    
    this.interval = setInterval(() => this.tick(), intervalMs);
  }

  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    this.isRunning = false;
    console.log(`[Executor] Stopped agent ${this.agent.name}.`);
  }

  private async tick(): Promise<void> {
    if (this.isTickRunning) {
      console.warn(`[Executor] Skipping tick for ${this.agent.name} — previous tick still running.`);
      return;
    }
    this.isTickRunning = true;
    try {
      await this.strategy.tick(this.agent, this.context);
    } catch (e: any) {
      console.error(`[Executor] Error in agent ${this.agent.name} tick: ${e.message}`);
    } finally {
      this.isTickRunning = false;
    }
  }
}
