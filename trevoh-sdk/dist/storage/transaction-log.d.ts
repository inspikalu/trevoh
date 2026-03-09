import { LocalStore } from './store';
import { Transaction } from '../agents/types';
export declare class TransactionLog {
    private store;
    private readonly STORAGE_KEY;
    constructor(store: LocalStore);
    add(transaction: Transaction): Promise<void>;
    list(): Promise<Transaction[]>;
    getByAgent(agentId: string): Promise<Transaction[]>;
    getByWallet(walletId: string): Promise<Transaction[]>;
    getBySignature(signature: string): Promise<Transaction | undefined>;
}
