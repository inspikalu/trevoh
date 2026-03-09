import { AgentConfig } from './types';
import { Strategy } from './strategy';
import { WalletManager } from '../wallet/manager';
import { RaydiumClient } from '../protocols/raydium/client';
import { JupiterClient } from '../protocols/jupiter/client';
import { KaminoClient } from '../protocols/kamino/client';
import { TransactionLog } from '../storage/transaction-log';
import { Keypair } from '@solana/web3.js';
import { EventEmitter } from '../events/emitter';
import { PythClient } from '../protocols/pyth/client';
import { Store } from '../storage/store';
export declare class AgentExecutor {
    private agent;
    private strategy;
    private context;
    private events;
    private interval;
    private isRunning;
    private isTickRunning;
    constructor(agent: AgentConfig, strategy: Strategy, keypair: Keypair, walletManager: WalletManager, raydiumClient: RaydiumClient, jupiterClient: JupiterClient, kaminoClient: KaminoClient, pythClient: PythClient, transactionLog: TransactionLog, store: Store, events: EventEmitter, aiApiKey?: string);
    start(intervalMs?: number): void;
    stop(): void;
    private tick;
}
