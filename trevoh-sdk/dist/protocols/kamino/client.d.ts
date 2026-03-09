import { Connection, PublicKey, Keypair } from '@solana/web3.js';
export declare class KaminoClient {
    private connection;
    constructor(connection: Connection);
    private cachedMarket;
    private getMarket;
    getPools(): Promise<{
        address: string;
        symbol: string;
        mint: string;
    }[]>;
    supply(keypair: Keypair, mint: PublicKey, amount: string): Promise<{
        signature: string;
    }>;
    withdraw(keypair: Keypair, mint: PublicKey, amount: string): Promise<{
        signature: string;
    }>;
    borrow(keypair: Keypair, mint: PublicKey, amount: string): Promise<{
        signature: string;
    }>;
    repay(keypair: Keypair, mint: PublicKey, amount: string): Promise<{
        signature: string;
    }>;
}
