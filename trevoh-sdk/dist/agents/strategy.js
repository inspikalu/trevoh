"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BasicDCAStrategy = exports.BalanceMonitorStrategy = void 0;
const web3_js_1 = require("@solana/web3.js");
class BalanceMonitorStrategy {
    constructor() {
        this.name = 'Balance Monitor';
        this.description = 'Observes and logs SOL and token balances periodically.';
    }
    async tick(agent, context) {
        const solBalance = await context.walletManager.getBalance(agent.walletId);
        const tokenBalances = await context.walletManager.getTokenBalances(agent.walletId);
        const msg = `[Strategy:${this.name}] Agent ${agent.name} Balance: ${solBalance} SOL, Tokens: ${tokenBalances.length}`;
        if (context.logger)
            context.logger.info(msg);
        else
            console.log(msg);
    }
}
exports.BalanceMonitorStrategy = BalanceMonitorStrategy;
class BasicDCAStrategy {
    constructor() {
        this.name = 'Basic DCA';
        this.description = 'Swaps 0.01 SOL for a target token if SOL balance is above 1.1 SOL.';
        this.SOL_MINT = 'So11111111111111111111111111111111111111112';
        this.targetMint = null;
        this.poolId = null;
    }
    async ensureInitialized(context) {
        if (this.targetMint && this.poolId)
            return true;
        console.log(`[Strategy:${this.name}] Initializing dynamic pool selection...`);
        const pools = await context.raydiumClient.getPools();
        // Find a pool that pairs SOL with something else
        const solPool = pools.find(p => (p.mintA?.address === this.SOL_MINT || p.mintB?.address === this.SOL_MINT) &&
            p.tvl > 100 // Minimal liquidity filter
        );
        if (solPool) {
            this.poolId = solPool.id;
            this.targetMint = solPool.mintA?.address === this.SOL_MINT ? solPool.mintB?.address : solPool.mintA?.address;
            console.log(`[Strategy:${this.name}] Selected Pool: ${this.poolId}, Target Token: ${this.targetMint}`);
            return true;
        }
        console.error(`[Strategy:${this.name}] Could not find a suitable SOL pool on Raydium.`);
        return false;
    }
    async tick(agent, context) {
        if (!(await this.ensureInitialized(context)))
            return;
        const balance = await context.walletManager.getBalance(agent.walletId);
        const log = context.logger || { info: console.log, error: console.error };
        if (balance > 1.1) {
            log.info(`[Strategy:${this.name}] Balance ${balance} SOL > 1.1. Executing DCA swap to ${this.targetMint}...`);
            try {
                const result = await context.raydiumClient.swap(context.keypair, this.poolId, new web3_js_1.PublicKey(this.SOL_MINT), new web3_js_1.PublicKey(this.targetMint), '10000000', // 0.01 SOL
                '0' // minAmountOut (relaxed for test)
                );
                await context.transactionLog.add({
                    signature: result.signature,
                    agentId: agent.id,
                    walletId: agent.walletId,
                    type: 'STRATEGY_DCA_SWAP',
                    status: 'CONFIRMED',
                    timestamp: new Date()
                });
                log.info(`[Strategy:${this.name}] Swap executed: ${result.signature}`);
            }
            catch (e) {
                log.error?.(`[Strategy:${this.name}] Swap failed: ${e.message}`);
            }
        }
        else {
            log.info(`[Strategy:${this.name}] Balance ${balance} SOL <= 1.1. Skipping tick.`);
        }
    }
}
exports.BasicDCAStrategy = BasicDCAStrategy;
