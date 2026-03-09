"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LLMReasoningStrategy = void 0;
const reasoning_engine_1 = require("./reasoning-engine");
const web3_js_1 = require("@solana/web3.js");
const client_1 = require("../protocols/pyth/client");
class LLMReasoningStrategy {
    constructor() {
        this.name = 'LLM Reasoning';
        this.description = 'Autonomous strategy driven by LLM analysis with pre-flight safety checks.';
        this.engine = null;
    }
    async tick(agent, context) {
        if (!this.engine) {
            this.engine = new reasoning_engine_1.ReasoningEngine(context.aiApiKey);
        }
        console.log(`[Strategy:${this.name}] Gathering market data for analysis...`);
        // 1. Gather Context
        const marketContext = await this.gatherMarketContext(agent, context);
        // 2. LLM Reasoning
        const decision = await this.engine.analyze(marketContext);
        console.log(`[Strategy:${this.name}] LLM Decision: ${decision.action} via ${decision.protocol}. Reason: ${decision.reasoning}`);
        if (decision.action === 'WAIT')
            return;
        // 3. Pre-flight Check (Wait for fresh data and validate against constraints)
        const isStillValid = await this.validateConstraints(decision.constraints, context);
        if (!isStillValid) {
            console.warn(`[Strategy:${this.name}] 🚨 PRE-FLIGHT CHECK FAILED. Market moved outside LLM constraints. Aborting trade.`);
            return;
        }
        // 4. Execution
        await this.executeDecision(agent, decision, context);
    }
    async gatherMarketContext(agent, context) {
        const solBalance = await context.walletManager.getBalance(agent.walletId);
        const tokens = await context.walletManager.getTokenBalances(agent.walletId);
        // Track Devnet USDC -> 'USDCoctVLVnvTXBEuP9s8hntucdJokbo17RwHuNXemT'
        const usdcToken = tokens.find(t => t.mint === 'USDCoctVLVnvTXBEuP9s8hntucdJokbo17RwHuNXemT');
        const usdcBalance = usdcToken ? parseFloat(usdcToken.uiAmount) : 0;
        const solPriceRaw = await context.pythClient.getLatestPrice(client_1.PythClient.SOL_USD_FEED_ID);
        const solPrice = solPriceRaw ? client_1.PythClient.toUiPrice(solPriceRaw) : 0;
        // Get Kamino yields (read-only from mainnet if devnet market data is sparse)
        const pools = await context.kaminoClient.getPools();
        const yields = {};
        pools.forEach(p => {
            // In a production app, we would fetch fresh APY here. 
            // For now, we use the fact that these pools exist as "real" context.
            yields[`KAMINO_${p.symbol}`] = 0.05 + Math.random() * 0.02;
        });
        return {
            prices: {
                'SOL': solPrice,
            },
            yields,
            balances: { 'SOL': solBalance, 'USDC': usdcBalance },
            timestamp: Date.now()
        };
    }
    async validateConstraints(constraints, context) {
        const now = Date.now();
        // Check expiration
        if (constraints.expirationMs && (now - constraints.timestamp > constraints.expirationMs)) {
            console.warn(`[Pre-flight] Decision expired (${now - constraints.timestamp}ms > ${constraints.expirationMs}ms)`);
            return false;
        }
        // Re-fetch live data
        const solPriceRaw = await context.pythClient.getLatestPrice(client_1.PythClient.SOL_USD_FEED_ID);
        const currentPrice = solPriceRaw ? client_1.PythClient.toUiPrice(solPriceRaw) : 0;
        if (constraints.maxPrice && currentPrice > constraints.maxPrice) {
            console.warn(`[Pre-flight] Price too high: $${currentPrice.toFixed(2)} > $${constraints.maxPrice.toFixed(2)}`);
            return false;
        }
        if (constraints.minPrice && currentPrice < constraints.minPrice) {
            console.warn(`[Pre-flight] Price too low: $${currentPrice.toFixed(2)} < $${constraints.minPrice.toFixed(2)}`);
            return false;
        }
        return true;
    }
    async executeDecision(agent, decision, context) {
        try {
            let signature = '';
            if (decision.action === 'STAKE' && decision.protocol === 'KAMINO') {
                const result = await context.kaminoClient.supply(context.keypair, new web3_js_1.PublicKey(decision.params.mint), decision.params.amount);
                signature = result.signature;
            }
            else if ((decision.action === 'BUY' || decision.action === 'SELL') && decision.protocol === 'RAYDIUM') {
                const result = await context.raydiumClient.swap(context.keypair, decision.params.poolId, new web3_js_1.PublicKey(decision.params.inputMint), new web3_js_1.PublicKey(decision.params.outputMint), decision.params.amount, '0');
                signature = result.signature;
            }
            // Add other actions here...
            if (signature) {
                await context.transactionLog.add({
                    signature,
                    agentId: agent.id,
                    walletId: agent.walletId,
                    type: `LLM_${decision.action}_${decision.protocol}`,
                    status: 'CONFIRMED',
                    timestamp: new Date()
                });
                console.log(`[Strategy:${this.name}] Execution successful: ${signature}`);
            }
        }
        catch (e) {
            console.error(`[Strategy:${this.name}] Execution failed: ${e.message}`);
        }
    }
}
exports.LLMReasoningStrategy = LLMReasoningStrategy;
