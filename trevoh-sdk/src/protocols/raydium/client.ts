import { 
  Connection, 
  PublicKey, 
  Keypair
} from '@solana/web3.js';
import {
  Raydium,
  TxVersion,
  ApiV3PoolInfoConcentratedItem,
  PoolUtils,
  toPercent,
} from '@raydium-io/raydium-sdk-v2';
import BN from 'bn.js';

export class RaydiumClient {
  private connection: Connection;
  private isDevnet: boolean;
  private raydiumInstances: Map<string, Raydium> = new Map();
  private poolMetadataCache: Map<string, { poolInfo: any, poolType: 'CPMM' | 'AMM' | 'CLMM' }> = new Map();

  constructor(connection: Connection, isDevnet: boolean = true) {
    this.connection = connection;
    this.isDevnet = isDevnet;
  }

  private async getRaydium(owner?: Keypair) {
    const ownerKey = owner ? owner.publicKey.toBase58() : 'public';
    
    if (this.raydiumInstances.has(ownerKey)) {
      return this.raydiumInstances.get(ownerKey)!;
    }

    console.log(`[RaydiumClient] Loading Raydium SDK instance for: ${ownerKey}`);
    const raydium = await Raydium.load({
      connection: this.connection,
      owner: owner,
      cluster: this.isDevnet ? 'devnet' : 'mainnet',
      disableLoadToken: true,
    });

    this.raydiumInstances.set(ownerKey, raydium);
    return raydium;
  }

  private async withRetry<T>(fn: () => Promise<T>, maxRetries = 3, initialDelay = 2000): Promise<T> {
    let delay = initialDelay;
    for (let i = 0; i < maxRetries; i++) {
      try {
        return await fn();
      } catch (e: any) {
        if (i === maxRetries - 1) throw e;
        const errMsg = e?.message || String(e);
        const isRateLimit = errMsg.includes('429') || errMsg.toLowerCase().includes('too many requests');
        const waitTime = isRateLimit ? delay * 2 : delay;
        
        console.warn(`[RaydiumClient] Retry ${i + 1}/${maxRetries} after error: ${errMsg}. Waiting ${waitTime}ms...`);
        if (!e?.message) {
          console.warn(`[RaydiumClient] Full error object for missing message:`, e);
        }
        await new Promise(r => setTimeout(r, waitTime));
        
        if (isRateLimit) delay *= 2; // Keep increasing delay for rate limits
      }
    }
    throw new Error('Max retries exceeded');
  }

  async getPools() {
    const raydium = await this.getRaydium();
    try {
      const poolList = await this.withRetry(() => raydium.api.getPoolList({
        pageSize: 10,
        page: 1,
      }));
      return poolList.data;
    } catch (e: any) {
      console.warn('Raydium API failed, returning empty list:', e.message);
      return [];
    }
  }

  async getPoolKeys(poolId: string) {
    const raydium = await this.getRaydium();
    return raydium.cpmm.getCpmmPoolKeys(poolId);
  }

  async addLiquidity(
    keypair: Keypair, 
    poolId: string, 
    amountA: string, 
    amountB: string,
    slippage: number = 0.01
  ) {
    const raydium = await this.getRaydium(keypair);
    const { poolInfo } = await raydium.cpmm.getPoolInfoFromRpc(poolId);

    const { execute } = await raydium.cpmm.addLiquidity({
      poolInfo,
      inputAmount: new BN(amountA),
      baseIn: true,
      slippage: toPercent(slippage),
      txVersion: TxVersion.V0,
    });

    const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true })) as any;
    return { signature: txId };
  }

  async removeLiquidity(
    keypair: Keypair, 
    poolId: string, 
    lpAmount: string,
    slippage: number = 0.01
  ) {
    const raydium = await this.getRaydium(keypair);
    const { poolInfo } = await raydium.cpmm.getPoolInfoFromRpc(poolId);

    const { execute } = await raydium.cpmm.withdrawLiquidity({
      poolInfo,
      lpAmount: new BN(lpAmount),
      slippage: toPercent(slippage),
      txVersion: TxVersion.V0,
    });

    const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true })) as any;
    return { signature: txId };
  }

  async swap(
    keypair: Keypair,
    poolId: string,
    inputMint: PublicKey,
    outputMint: PublicKey,
    amountIn: string,
    minAmountOut: string,
    slippage: number = 0.01
  ) {
    try {
      const raydium = await this.getRaydium(keypair);
      
      // Attempt to determine pool type by fetching info
      let poolInfo: any;
      let poolType: 'CPMM' | 'AMM' | 'CLMM' = 'CPMM';

      if (this.poolMetadataCache.has(poolId)) {
        const cached = this.poolMetadataCache.get(poolId)!;
        poolInfo = cached.poolInfo;
        poolType = cached.poolType;
      } else {
        try {
          console.log(`[RaydiumClient] Fetching pool info for ${poolId} (CPMM)...`);
          const cpmmInfo = await this.withRetry(() => raydium.cpmm.getPoolInfoFromRpc(poolId));
          poolInfo = cpmmInfo.poolInfo;
          poolType = 'CPMM';
        } catch (e) {
          try {
            console.log(`[RaydiumClient] Trying CLMM for ${poolId}...`);
            // Use any to avoid type issues with different SDK versions
            const clmmInfo = await this.withRetry(() => (raydium as any).clmm.getPoolInfoFromRpc(poolId)) as any;
            poolInfo = clmmInfo.poolInfo;
            poolType = 'CLMM';
          } catch (ce) {
            console.log(`[RaydiumClient] Pool ${poolId} not found in CPMM/CLMM, trying AMM V4 API...`);
            try {
              const poolData = await this.withRetry(() => raydium.api.fetchPoolById({ ids: poolId }));
              if (poolData && poolData[0]) {
                poolInfo = poolData[0];
                poolType = 'AMM';
              } else {
                throw new Error('Pool not found in API');
              }
            } catch (ae: any) {
              throw new Error(`Failed to identify pool type for ${poolId}: ${ae.message}`);
            }
          }
        }
        this.poolMetadataCache.set(poolId, { poolInfo, poolType });
      }

      console.log(`[RaydiumClient] Executing ${poolType} swap...`);

      if (poolType === 'CPMM') {
        const { rpcData } = await raydium.cpmm.getPoolInfoFromRpc(poolId);
        const computed = raydium.cpmm.computeSwapAmount({
          pool: rpcData as any,
          amountIn: new BN(amountIn),
          outputMint: outputMint.toBase58(),
          slippage,
          swapBaseIn: true,
        });

        const { execute } = await raydium.cpmm.swap({
          poolInfo,
          inputAmount: new BN(amountIn),
          baseIn: true,
          slippage: slippage,
          swapResult: {
            inputAmount: computed.amountIn,
            outputAmount: computed.amountOut
          },
          txVersion: TxVersion.V0,
        });

        const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true }) as any) as any;
        return { signature: txId };
      } else if (poolType === 'CLMM') {
        // CLMM Swap
        console.log(`[RaydiumClient] Fetching pool info and tick data for CLMM...`);
        const clmmInfo = await (raydium as any).clmm.getPoolInfoFromRpc(poolId) as any;
        const epochInfo = await this.connection.getEpochInfo();

        console.log(`[RaydiumClient] poolId for indexing: ${poolId}`);
        console.log(`[RaydiumClient] clmmInfo.tickData keys:`, Object.keys(clmmInfo.tickData));
        
        const tickArrayCache = clmmInfo.tickData[poolId] || clmmInfo.tickData[new PublicKey(poolId).toBase58()];
        console.log(`[RaydiumClient] tickArrayCache present: ${!!tickArrayCache}`);

        console.log(`[RaydiumClient] Computing amount out and remaining accounts using PoolUtils...`);
        const computeResult = PoolUtils.computeAmountOut({
          poolInfo: clmmInfo.computePoolInfo,
          tickArrayCache,
          baseMint: inputMint,
          amountIn: new BN(amountIn),
          slippage: slippage,
          epochInfo,
          catchLiquidityInsufficient: false,
        });

        const swapArgs = {
          poolInfo: clmmInfo.poolInfo,
          poolKeys: clmmInfo.poolKeys,
          inputMint: inputMint,
          amountIn: new BN(amountIn),
          amountOutMin: computeResult.minAmountOut.amount,
          observationId: clmmInfo.poolInfo.observationId,
          ownerInfo: { useSOLBalance: true },
          remainingAccounts: computeResult.remainingAccounts,
          txVersion: TxVersion.V0,
        };
        
        console.log(`[RaydiumClient] Calling clmm.swap with ${computeResult.remainingAccounts.length} remaining accounts`);
        const { execute } = await (raydium as any).clmm.swap(swapArgs);

        const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true }) as any) as any;
        return { signature: txId };
      } else {
        // AMM V4 Swap
        const { execute } = await raydium.liquidity.swap({
          poolInfo,
          amountIn: new BN(amountIn),
          amountOut: new BN(minAmountOut),
          fixedSide: 'in',
          inputMint: inputMint.toBase58(),
          txVersion: TxVersion.V0,
        });

        const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true }) as any) as any;
        return { signature: txId };
      }
    } catch (err: any) {
      console.error(`[RaydiumClient] Swap error:`, err?.message || err);
      if (err?.stack) console.error(`[RaydiumClient] Swap error stack:`, err.stack);
      throw err;
    }
  }
}
