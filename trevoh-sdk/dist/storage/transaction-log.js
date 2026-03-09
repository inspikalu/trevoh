"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransactionLog = void 0;
class TransactionLog {
    constructor(store) {
        this.STORAGE_KEY = 'transactions';
        this.store = store;
    }
    async add(transaction) {
        const transactions = await this.list();
        transactions.push(transaction);
        await this.store.save(this.STORAGE_KEY, transactions);
    }
    async list() {
        const transactions = await this.store.load(this.STORAGE_KEY);
        return Array.isArray(transactions) ? transactions : [];
    }
    async getByAgent(agentId) {
        const transactions = await this.list();
        return transactions.filter(tx => tx.agentId === agentId);
    }
    async getByWallet(walletId) {
        const transactions = await this.list();
        return transactions.filter(tx => tx.walletId === walletId);
    }
    async getBySignature(signature) {
        const transactions = await this.list();
        return transactions.find(tx => tx.signature === signature);
    }
}
exports.TransactionLog = TransactionLog;
