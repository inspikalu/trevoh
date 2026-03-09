"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HighFrequencyDemoStrategy = void 0;
const web3_js_1 = require("@solana/web3.js");
class HighFrequencyDemoStrategy {
    constructor() {
        this.name = 'High Frequency Demo';
        this.description = 'Live demo strategy: trades 0.001 SOL frequently to provide immediate visual feedback.';
        this.SOL_MINT = 'So11111111111111111111111111111111111111112';
        this.targetMint = null;
        this.poolId = null;
        this.isBuying = true;
    }
    async ensureInitialized(context) {
        if (this.targetMint && this.poolId)
            return true;
        const pools = await context.raydiumClient.getPools();
        const solPool = pools.find(p => (p.mintA?.address === this.SOL_MINT || p.mintB?.address === this.SOL_MINT) &&
            p.tvl > 10);
        if (solPool) {
            this.poolId = solPool.id;
            this.targetMint = solPool.mintA?.address === this.SOL_MINT ? solPool.mintB?.address : solPool.mintA?.address;
            return true;
        }
        return false;
    }
    async tick(agent, context) {
        if (!(await this.ensureInitialized(context)))
            return;
        const solBalance = await context.walletManager.getBalance(agent.walletId);
        if (this.isBuying && solBalance > 0.05) {
            console.log(`[Demo] 🚀 DEMO BUY: Swapping 0.001 SOL for ${this.targetMint}`);
            try {
                const result = await context.raydiumClient.swap(context.keypair, this.poolId, new web3_js_1.PublicKey(this.SOL_MINT), new web3_js_1.PublicKey(this.targetMint), '1000000', // 0.001 SOL
                '0');
                await context.transactionLog.add({
                    signature: result.signature,
                    agentId: agent.id,
                    walletId: agent.walletId,
                    type: 'DEMO_BUY',
                    status: 'CONFIRMED',
                    timestamp: new Date()
                });
                this.isBuying = false; // Alternate for demo
            }
            catch (e) {
                console.error(`[Demo] Buy failed: ${e.message}`);
            }
        }
        else {
            console.log(`[Demo] 💰 DEMO SELL: Swapping tokens back to SOL`);
            try {
                const tokens = await context.walletManager.getTokenBalances(agent.walletId);
                const targetToken = tokens.find(t => t.mint === this.targetMint);
                if (targetToken && parseFloat(targetToken.uiAmount) > 0) {
                    const amountIn = (parseFloat(targetToken.uiAmount) * Math.pow(10, 6)).toFixed(0);
                    const result = await context.raydiumClient.swap(context.keypair, this.poolId, new web3_js_1.PublicKey(this.targetMint), new web3_js_1.PublicKey(this.SOL_MINT), amountIn, '0');
                    await context.transactionLog.add({
                        signature: result.signature,
                        agentId: agent.id,
                        walletId: agent.walletId,
                        type: 'DEMO_SELL',
                        status: 'CONFIRMED',
                        timestamp: new Date()
                    });
                }
                this.isBuying = true;
            }
            catch (e) {
                console.error(`[Demo] Sell failed: ${e.message}`);
            }
        }
    }
}
exports.HighFrequencyDemoStrategy = HighFrequencyDemoStrategy;
