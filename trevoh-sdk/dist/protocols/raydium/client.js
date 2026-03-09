"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RaydiumClient = void 0;
const web3_js_1 = require("@solana/web3.js");
const raydium_sdk_v2_1 = require("@raydium-io/raydium-sdk-v2");
const bn_js_1 = __importDefault(require("bn.js"));
class RaydiumClient {
    constructor(connection, isDevnet = true) {
        this.raydiumInstances = new Map();
        this.poolMetadataCache = new Map();
        this.connection = connection;
        this.isDevnet = isDevnet;
    }
    async getRaydium(owner) {
        const ownerKey = owner ? owner.publicKey.toBase58() : 'public';
        if (this.raydiumInstances.has(ownerKey)) {
            return this.raydiumInstances.get(ownerKey);
        }
        console.log(`[RaydiumClient] Loading Raydium SDK instance for: ${ownerKey}`);
        const raydium = await raydium_sdk_v2_1.Raydium.load({
            connection: this.connection,
            owner: owner,
            cluster: this.isDevnet ? 'devnet' : 'mainnet',
            disableLoadToken: true,
        });
        this.raydiumInstances.set(ownerKey, raydium);
        return raydium;
    }
    async withRetry(fn, maxRetries = 3, initialDelay = 2000) {
        let delay = initialDelay;
        for (let i = 0; i < maxRetries; i++) {
            try {
                return await fn();
            }
            catch (e) {
                if (i === maxRetries - 1)
                    throw e;
                const errMsg = e?.message || String(e);
                const isRateLimit = errMsg.includes('429') || errMsg.toLowerCase().includes('too many requests');
                const waitTime = isRateLimit ? delay * 2 : delay;
                console.warn(`[RaydiumClient] Retry ${i + 1}/${maxRetries} after error: ${errMsg}. Waiting ${waitTime}ms...`);
                if (!e?.message) {
                    console.warn(`[RaydiumClient] Full error object for missing message:`, e);
                }
                await new Promise(r => setTimeout(r, waitTime));
                if (isRateLimit)
                    delay *= 2; // Keep increasing delay for rate limits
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
        }
        catch (e) {
            console.warn('Raydium API failed, returning empty list:', e.message);
            return [];
        }
    }
    async getPoolKeys(poolId) {
        const raydium = await this.getRaydium();
        return raydium.cpmm.getCpmmPoolKeys(poolId);
    }
    async addLiquidity(keypair, poolId, amountA, amountB, slippage = 0.01) {
        const raydium = await this.getRaydium(keypair);
        const { poolInfo } = await raydium.cpmm.getPoolInfoFromRpc(poolId);
        const { execute } = await raydium.cpmm.addLiquidity({
            poolInfo,
            inputAmount: new bn_js_1.default(amountA),
            baseIn: true,
            slippage: (0, raydium_sdk_v2_1.toPercent)(slippage),
            txVersion: raydium_sdk_v2_1.TxVersion.V0,
        });
        const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true }));
        return { signature: txId };
    }
    async removeLiquidity(keypair, poolId, lpAmount, slippage = 0.01) {
        const raydium = await this.getRaydium(keypair);
        const { poolInfo } = await raydium.cpmm.getPoolInfoFromRpc(poolId);
        const { execute } = await raydium.cpmm.withdrawLiquidity({
            poolInfo,
            lpAmount: new bn_js_1.default(lpAmount),
            slippage: (0, raydium_sdk_v2_1.toPercent)(slippage),
            txVersion: raydium_sdk_v2_1.TxVersion.V0,
        });
        const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true }));
        return { signature: txId };
    }
    async swap(keypair, poolId, inputMint, outputMint, amountIn, minAmountOut, slippage = 0.01) {
        try {
            const raydium = await this.getRaydium(keypair);
            // Attempt to determine pool type by fetching info
            let poolInfo;
            let poolType = 'CPMM';
            if (this.poolMetadataCache.has(poolId)) {
                const cached = this.poolMetadataCache.get(poolId);
                poolInfo = cached.poolInfo;
                poolType = cached.poolType;
            }
            else {
                try {
                    console.log(`[RaydiumClient] Fetching pool info for ${poolId} (CPMM)...`);
                    const cpmmInfo = await this.withRetry(() => raydium.cpmm.getPoolInfoFromRpc(poolId));
                    poolInfo = cpmmInfo.poolInfo;
                    poolType = 'CPMM';
                }
                catch (e) {
                    try {
                        console.log(`[RaydiumClient] Trying CLMM for ${poolId}...`);
                        // Use any to avoid type issues with different SDK versions
                        const clmmInfo = await this.withRetry(() => raydium.clmm.getPoolInfoFromRpc(poolId));
                        poolInfo = clmmInfo.poolInfo;
                        poolType = 'CLMM';
                    }
                    catch (ce) {
                        console.log(`[RaydiumClient] Pool ${poolId} not found in CPMM/CLMM, trying AMM V4 API...`);
                        try {
                            const poolData = await this.withRetry(() => raydium.api.fetchPoolById({ ids: poolId }));
                            if (poolData && poolData[0]) {
                                poolInfo = poolData[0];
                                poolType = 'AMM';
                            }
                            else {
                                throw new Error('Pool not found in API');
                            }
                        }
                        catch (ae) {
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
                    pool: rpcData,
                    amountIn: new bn_js_1.default(amountIn),
                    outputMint: outputMint.toBase58(),
                    slippage,
                    swapBaseIn: true,
                });
                const { execute } = await raydium.cpmm.swap({
                    poolInfo,
                    inputAmount: new bn_js_1.default(amountIn),
                    baseIn: true,
                    slippage: slippage,
                    swapResult: {
                        inputAmount: computed.amountIn,
                        outputAmount: computed.amountOut
                    },
                    txVersion: raydium_sdk_v2_1.TxVersion.V0,
                });
                const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true }));
                return { signature: txId };
            }
            else if (poolType === 'CLMM') {
                // CLMM Swap
                console.log(`[RaydiumClient] Fetching pool info and tick data for CLMM...`);
                const clmmInfo = await raydium.clmm.getPoolInfoFromRpc(poolId);
                const epochInfo = await this.connection.getEpochInfo();
                console.log(`[RaydiumClient] poolId for indexing: ${poolId}`);
                console.log(`[RaydiumClient] clmmInfo.tickData keys:`, Object.keys(clmmInfo.tickData));
                const tickArrayCache = clmmInfo.tickData[poolId] || clmmInfo.tickData[new web3_js_1.PublicKey(poolId).toBase58()];
                console.log(`[RaydiumClient] tickArrayCache present: ${!!tickArrayCache}`);
                console.log(`[RaydiumClient] Computing amount out and remaining accounts using PoolUtils...`);
                const computeResult = raydium_sdk_v2_1.PoolUtils.computeAmountOut({
                    poolInfo: clmmInfo.computePoolInfo,
                    tickArrayCache,
                    baseMint: inputMint,
                    amountIn: new bn_js_1.default(amountIn),
                    slippage: slippage,
                    epochInfo,
                    catchLiquidityInsufficient: false,
                });
                const swapArgs = {
                    poolInfo: clmmInfo.poolInfo,
                    poolKeys: clmmInfo.poolKeys,
                    inputMint: inputMint,
                    amountIn: new bn_js_1.default(amountIn),
                    amountOutMin: computeResult.minAmountOut.amount,
                    observationId: clmmInfo.poolInfo.observationId,
                    ownerInfo: { useSOLBalance: true },
                    remainingAccounts: computeResult.remainingAccounts,
                    txVersion: raydium_sdk_v2_1.TxVersion.V0,
                };
                console.log(`[RaydiumClient] Calling clmm.swap with ${computeResult.remainingAccounts.length} remaining accounts`);
                const { execute } = await raydium.clmm.swap(swapArgs);
                const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true }));
                return { signature: txId };
            }
            else {
                // AMM V4 Swap
                const { execute } = await raydium.liquidity.swap({
                    poolInfo,
                    amountIn: new bn_js_1.default(amountIn),
                    amountOut: new bn_js_1.default(minAmountOut),
                    fixedSide: 'in',
                    inputMint: inputMint.toBase58(),
                    txVersion: raydium_sdk_v2_1.TxVersion.V0,
                });
                const { txId } = await this.withRetry(() => execute({ sendAndConfirm: true }));
                return { signature: txId };
            }
        }
        catch (err) {
            console.error(`[RaydiumClient] Swap error:`, err?.message || err);
            if (err?.stack)
                console.error(`[RaydiumClient] Swap error stack:`, err.stack);
            throw err;
        }
    }
}
exports.RaydiumClient = RaydiumClient;
