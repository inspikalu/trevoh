"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WalletManager = void 0;
const web3_js_1 = require("@solana/web3.js");
const encryption_1 = require("./encryption");
class WalletManager {
    constructor(rpcUrl = 'https://api.devnet.solana.com', store) {
        this.wallets = new Map();
        this.connection = new web3_js_1.Connection(rpcUrl, 'confirmed');
        this.store = store;
    }
    async loadWallets() {
        if (!this.store)
            return;
        const storedWallets = await this.store.load('wallets') || {};
        Object.entries(storedWallets).forEach(([id, info]) => {
            this.wallets.set(id, info);
        });
    }
    async saveWallets() {
        if (!this.store)
            return;
        const data = {};
        this.wallets.forEach((info, id) => {
            data[id] = info;
        });
        await this.store.save('wallets', data);
    }
    async create(password) {
        const keypair = web3_js_1.Keypair.generate();
        const id = keypair.publicKey.toBase58();
        const secretHex = Buffer.from(keypair.secretKey).toString('hex');
        const encryptedKey = await encryption_1.EncryptionService.encrypt(secretHex, password);
        const walletInfo = { id, publicKey: id, encryptedKey };
        this.wallets.set(id, walletInfo);
        await this.saveWallets();
        return walletInfo;
    }
    async import(secretKeyArray, password) {
        const keypair = web3_js_1.Keypair.fromSecretKey(secretKeyArray);
        const id = keypair.publicKey.toBase58();
        const secretHex = Buffer.from(keypair.secretKey).toString('hex');
        const encryptedKey = await encryption_1.EncryptionService.encrypt(secretHex, password);
        const walletInfo = { id, publicKey: id, encryptedKey };
        this.wallets.set(id, walletInfo);
        await this.saveWallets();
        return walletInfo;
    }
    list() {
        return Array.from(this.wallets.values());
    }
    get(walletId) {
        return this.wallets.get(walletId);
    }
    async delete(walletId) {
        const deleted = this.wallets.delete(walletId);
        if (deleted) {
            await this.saveWallets();
        }
        return deleted;
    }
    async getBalance(walletId) {
        const wallet = this.get(walletId);
        if (!wallet)
            throw new Error('Wallet not found');
        const balance = await this.connection.getBalance(new web3_js_1.PublicKey(wallet.publicKey));
        return balance / web3_js_1.LAMPORTS_PER_SOL;
    }
    async getTokenBalances(walletId) {
        const wallet = this.get(walletId);
        if (!wallet)
            throw new Error('Wallet not found');
        const tokenAccounts = await this.connection.getParsedTokenAccountsByOwner(new web3_js_1.PublicKey(wallet.publicKey), { programId: new web3_js_1.PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA') });
        return tokenAccounts.value.map((account) => {
            const parsed = account.account.data.parsed.info;
            const decimals = parsed.tokenAmount.decimals;
            const balance = parsed.tokenAmount.uiAmount || 0;
            return {
                mint: parsed.mint,
                balance,
                decimals,
                uiAmount: parsed.tokenAmount.uiAmountString || '0',
            };
        });
    }
    async getDecryptedKeypair(walletId, password) {
        const wallet = this.get(walletId);
        if (!wallet)
            throw new Error('Wallet not found');
        const secretHex = await encryption_1.EncryptionService.decrypt(wallet.encryptedKey, password);
        const secretKeyArray = Uint8Array.from(Buffer.from(secretHex, 'hex'));
        return web3_js_1.Keypair.fromSecretKey(secretKeyArray);
    }
}
exports.WalletManager = WalletManager;
