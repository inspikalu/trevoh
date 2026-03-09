import { LocalStore } from './store';
import { Transaction } from '../agents/types';

export class TransactionLog {
  private store: LocalStore;
  private readonly STORAGE_KEY = 'transactions';

  constructor(store: LocalStore) {
    this.store = store;
  }

  async add(transaction: Transaction): Promise<void> {
    const transactions = await this.list();
    transactions.push(transaction);
    await this.store.save(this.STORAGE_KEY, transactions);
  }

  async list(): Promise<Transaction[]> {
    const transactions = await this.store.load(this.STORAGE_KEY);
    return Array.isArray(transactions) ? transactions : [];
  }

  async getByAgent(agentId: string): Promise<Transaction[]> {
    const transactions = await this.list();
    return transactions.filter(tx => tx.agentId === agentId);
  }

  async getByWallet(walletId: string): Promise<Transaction[]> {
    const transactions = await this.list();
    return transactions.filter(tx => tx.walletId === walletId);
  }

  async getBySignature(signature: string): Promise<Transaction | undefined> {
    const transactions = await this.list();
    return transactions.find(tx => tx.signature === signature);
  }
}
