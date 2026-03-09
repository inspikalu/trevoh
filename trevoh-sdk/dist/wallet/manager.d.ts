import { Keypair } from '@solana/web3.js';
import { LocalStore } from '../storage/store';
export interface WalletInfo {
    id: string;
    publicKey: string;
    encryptedKey: string;
}
export declare class WalletManager {
    private wallets;
    private connection;
    private store;
    constructor(rpcUrl?: string, store?: LocalStore);
    loadWallets(): Promise<void>;
    private saveWallets;
    create(password: string): Promise<WalletInfo>;
    import(secretKeyArray: Uint8Array, password: string): Promise<WalletInfo>;
    list(): WalletInfo[];
    get(walletId: string): WalletInfo | undefined;
    delete(walletId: string): Promise<boolean>;
    getBalance(walletId: string): Promise<number>;
    getTokenBalances(walletId: string): Promise<{
        mint: string;
        balance: number;
        decimals: number;
        uiAmount: string;
    }[]>;
    getDecryptedKeypair(walletId: string, password: string): Promise<Keypair>;
}
