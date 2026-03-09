import { Connection, PublicKey, Keypair } from '@solana/web3.js';
export declare class RaydiumClient {
    private connection;
    private isDevnet;
    private raydiumInstances;
    private poolMetadataCache;
    constructor(connection: Connection, isDevnet?: boolean);
    private getRaydium;
    private withRetry;
    getPools(): Promise<import("@raydium-io/raydium-sdk-v2").ApiV3PoolInfoItem[]>;
    getPoolKeys(poolId: string): Promise<import("@raydium-io/raydium-sdk-v2").CpmmKeys>;
    addLiquidity(keypair: Keypair, poolId: string, amountA: string, amountB: string, slippage?: number): Promise<{
        signature: any;
    }>;
    removeLiquidity(keypair: Keypair, poolId: string, lpAmount: string, slippage?: number): Promise<{
        signature: any;
    }>;
    swap(keypair: Keypair, poolId: string, inputMint: PublicKey, outputMint: PublicKey, amountIn: string, minAmountOut: string, slippage?: number): Promise<{
        signature: any;
    }>;
}
