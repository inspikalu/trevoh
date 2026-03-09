import { AgentConfig } from './types';
import { EventEmitter } from '../events/emitter';
import { Store } from '../storage/store';
import { Strategy } from './strategy';
import { WalletManager } from '../wallet/manager';
import { RaydiumClient } from '../protocols/raydium/client';
import { JupiterClient } from '../protocols/jupiter/client';
import { KaminoClient } from '../protocols/kamino/client';
import { PythClient } from '../protocols/pyth/client';
import { TransactionLog } from '../storage/transaction-log';
export declare class AgentOrchestrator {
    private agents;
    private executors;
    private events;
    private store?;
    constructor(events: EventEmitter, store?: Store);
    loadAgents(): Promise<void>;
    private persist;
    register(agent: AgentConfig): Promise<void>;
    get(id: string): AgentConfig | undefined;
    list(): AgentConfig[];
    updateStatus(id: string, status: AgentConfig['status']): Promise<boolean>;
    assignWallet(agentId: string, walletId: string): Promise<boolean>;
    startAgent(id: string, strategy: Strategy, walletManager: WalletManager, raydiumClient: RaydiumClient, jupiterClient: JupiterClient, kaminoClient: KaminoClient, pythClient: PythClient, transactionLog: TransactionLog, password: string, intervalMs?: number, aiApiKey?: string): Promise<boolean>;
    stopAgent(id: string): Promise<boolean>;
}
