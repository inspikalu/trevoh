import { AgentConfig } from './types';
import { WalletManager } from '../wallet/manager';
import { RaydiumClient } from '../protocols/raydium/client';
import { TransactionLog } from '../storage/transaction-log';
import { PythClient } from '../protocols/pyth/client';
import { Keypair } from '@solana/web3.js';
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
export declare class BalanceMonitorStrategy implements Strategy {
    name: string;
    description: string;
    tick(agent: AgentConfig, context: StrategyContext): Promise<void>;
}
export declare class BasicDCAStrategy implements Strategy {
    name: string;
    description: string;
    private readonly SOL_MINT;
    private targetMint;
    private poolId;
    private ensureInitialized;
    tick(agent: AgentConfig, context: StrategyContext): Promise<void>;
}
