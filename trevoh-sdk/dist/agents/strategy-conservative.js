"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdvancedConservativeStrategy = void 0;
const web3_js_1 = require("@solana/web3.js");
const client_1 = require("../protocols/pyth/client");
const reasoning_engine_1 = require("./reasoning-engine");
const strategy_config_1 = require("./strategy-config");
class AdvancedConservativeStrategy {
    constructor(config) {
        this.name = 'Advanced Conservative';
        this.description = 'Trend-following DCA with stop-loss. Uses AI for yield optimization when not actively buying.';
        this.SOL_MINT = 'So11111111111111111111111111111111111111112';
        this.targetMint = null;
        this.poolId = null;
        this.engine = null;
        // State tracked in memory across ticks
        this.lastBuyPrice = null;
        this.tokenBalance = 0;
        this.isHalted = false;
        this.peakPortfolioValue = 0;
        this.config = { ...strategy_config_1.DEFAULT_STRATEGY_CONFIG.conservative, ...config };
    }
    async ensureInitialized(context) {
        if (this.targetMint && this.poolId)
            return true;
        this.log(context, `Searching for stable liquidity pools on Raydium...`);
        try {
            const pools = await context.raydiumClient.getPools();
            // Find a stable, high-liquidity SOL pool (TVL > 1000 for conservative)
            const solPool = pools
                .filter(p => (p.mintA?.address === this.SOL_MINT || p.mintB?.address === this.SOL_MINT) && p.tvl > 1000)
                .sort((a, b) => b.tvl - a.tvl)[0];
            if (solPool) {
                if (!this.poolId) {
                    this.log(context, `Stable pool identified: **${solPool.id.slice(0, 8)}...**. Monitoring for trend-following activity.`);
                }
                this.poolId = solPool.id;
                this.targetMint = solPool.mintA?.address === this.SOL_MINT ? solPool.mintB?.address : solPool.mintA?.address;
                return true;
            }
        }
        catch (e) {
            this.log(context, `Discovery failed. Reverting to primary stable pool.`, 'warn');
        }
        // Default to a known stable devnet pair if discovery fails
        this.poolId = 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM';
        this.targetMint = 'USDCoctVLVnvTXBEuP9s8hntucdJokbo17RwHuNXemT';
        return true;
    }
    log(ctx, msg, level = 'info') {
        const formatted = `[Strategy:${this.name}] ${msg}`;
        if (ctx.logger) {
            if (level === 'error')
                ctx.logger.error?.(formatted);
            else if (level === 'warn')
                ctx.logger.warn?.(formatted);
            else
                ctx.logger.info(formatted);
        }
        else {
            if (level === 'error')
                console.error(formatted);
            else if (level === 'warn')
                console.warn(formatted);
            else
                console.log(formatted);
        }
    }
    async tick(agent, context) {
        // --- Persistent State Loading ---
        const stateKey = `state_${this.name}_${agent.id}`;
        const savedState = await context.store.load(stateKey) || {};
        if (savedState.lastBuyPrice)
            this.lastBuyPrice = savedState.lastBuyPrice;
        if (savedState.poolId)
            this.poolId = savedState.poolId;
        if (savedState.targetMint)
            this.targetMint = savedState.targetMint;
        if (savedState.peakPortfolioValue)
            this.peakPortfolioValue = savedState.peakPortfolioValue;
        if (savedState.isHalted)
            this.isHalted = savedState.isHalted;
        if (this.isHalted) {
            this.log(context, `**META-AWARENESS HALT**: Execution suspended due to excessive drawdown. Capital preservation active.`, 'warn');
            return;
        }
        if (!(await this.ensureInitialized(context)))
            return;
        if (!this.engine)
            this.engine = new reasoning_engine_1.ReasoningEngine(context.aiApiKey);
        const solBalance = await context.walletManager.getBalance(agent.walletId);
        // Simple state tracking for demo purposes. In production, this would read from the agent's persisted state.
        const tokens = await context.walletManager.getTokenBalances(agent.walletId);
        const targetToken = tokens.find(t => t.mint === this.targetMint);
        this.tokenBalance = targetToken ? parseFloat(targetToken.uiAmount) : 0;
        // Fetch Pyth Prices
        const currentPythPrice = await context.pythClient.getLatestPrice(client_1.PythClient.SOL_USD_FEED_ID);
        const emaPythPrice = await context.pythClient.getLatestEMAPrice(client_1.PythClient.SOL_USD_FEED_ID);
        if (!currentPythPrice || !emaPythPrice) {
            this.log(context, `Unable to fetch Pyth oracle data. Skipping tick.`, 'warn');
            return;
        }
        const currentPrice = client_1.PythClient.toUiPrice(currentPythPrice);
        const emaPrice = client_1.PythClient.toUiPrice(emaPythPrice);
        const trendIsUp = currentPrice > emaPrice;
        // --- Meta-Awareness Portfolio Tracking ---
        const currentPortfolioValue = (solBalance * currentPrice) + this.tokenBalance;
        if (currentPortfolioValue > this.peakPortfolioValue) {
            if (this.peakPortfolioValue === 0) {
                this.log(context, `Portfolio tracking initialized. Starting balance: **$${currentPortfolioValue.toFixed(2)}**.`);
            }
            this.peakPortfolioValue = currentPortfolioValue;
        }
        else if (this.peakPortfolioValue > 0 && currentPortfolioValue < this.peakPortfolioValue * (1 - this.config.drawdownHaltThreshold)) { // Use Configurable Drawdown
            this.log(context, `**DRAWDOWN ALERT**: Portfolio value has declined ${(this.config.drawdownHaltThreshold * 100).toFixed(0)}% from peak ($${this.peakPortfolioValue.toFixed(2)}). Automated halt triggered for capital protection.`, 'error');
            this.isHalted = true;
            await context.transactionLog.add({
                signature: 'SYSTEM_HALT',
                agentId: agent.id,
                walletId: agent.walletId,
                type: 'META_AWARE_HALT',
                status: 'CONFIRMED',
                timestamp: new Date()
            });
            return;
        }
        // ----------------------------------------
        this.log(context, `SOL Price: $${currentPrice.toFixed(2)} | EMA: $${emaPrice.toFixed(2)} | Trend: ${trendIsUp ? 'UP ▲' : 'DOWN ▼'}`);
        // Risk Control: Stop Loss (if we've bought and price drops 2%)
        if (this.lastBuyPrice && this.tokenBalance > 0) {
            const stopLossPrice = this.lastBuyPrice * (1 - this.config.stopLossThreshold);
            if (currentPrice < stopLossPrice) {
                this.log(context, `**STOP LOSS TRIGGERED** at $${currentPrice.toFixed(2)} (< $${stopLossPrice.toFixed(2)}). Initializing liquidation...`, 'warn');
                try {
                    // Sell all back to SOL
                    const amountIn = (this.tokenBalance * Math.pow(10, 6)).toFixed(0);
                    const result = await context.raydiumClient.swap(context.keypair, this.poolId, new web3_js_1.PublicKey(this.targetMint), new web3_js_1.PublicKey(this.SOL_MINT), amountIn, '0');
                    await context.transactionLog.add({
                        signature: result.signature,
                        agentId: agent.id,
                        walletId: agent.walletId,
                        type: 'STRATEGY_STOP_LOSS',
                        status: 'CONFIRMED',
                        timestamp: new Date()
                    });
                    this.lastBuyPrice = null; // Reset
                    this.log(context, `**LIQUIDATION COMPLETE**: Position sold to mitigate further losses. Tx: \`${result.signature}\``);
                    return; // Skip buying if we just stopped out
                }
                catch (e) {
                    this.log(context, `Stop loss failed: ${e.message}`, 'error');
                }
            }
        }
        // Trend Following DCA: Buy if trend is UP and we have enough SOL
        if (trendIsUp && solBalance > this.config.dcaMinBalanceSol) {
            this.log(context, `**BULLISH TREND DETECTED**. Initiating DCA-entry purchase...`);
            try {
                // Calculate position size as % of balance
                const totalLamports = solBalance * 1000000000;
                const tradeLamports = Math.floor(totalLamports * this.config.dcaPositionSizePercent);
                const result = await context.raydiumClient.swap(context.keypair, this.poolId, new web3_js_1.PublicKey(this.SOL_MINT), new web3_js_1.PublicKey(this.targetMint), tradeLamports.toString(), '0');
                await context.transactionLog.add({
                    signature: result.signature,
                    agentId: agent.id,
                    walletId: agent.walletId,
                    type: 'STRATEGY_DCA_BUY',
                    status: 'CONFIRMED',
                    timestamp: new Date()
                });
                this.lastBuyPrice = currentPrice; // Update tracker
                this.log(context, `**TRADE CONFIRMED**: DCA Buy executed at $${currentPrice.toFixed(2)}. Tx: \`${result.signature}\``);
            }
            catch (e) {
                this.log(context, `Buy failed: ${e.message}`, 'error');
            }
        }
        else if (trendIsUp) {
            this.log(context, `📉 **DCA OPPORTUNITY**: Bullish trend detected, but insufficient SOL balance.\n\n**Fund this wallet:** \`${agent.walletId}\``, 'warn');
        }
        else {
            this.log(context, `Trend neutral or bearish ($${(currentPrice - emaPrice).toFixed(4)} offset). Standing by...`);
            this.log(context, `Consulting AI engine for yield opportunities...`);
            const marketContext = await this.gatherMarketContext(agent, context, solBalance, currentPrice);
            const decision = await this.engine.analyze(marketContext);
            if (decision.action !== 'WAIT') {
                this.log(context, `**AI RECOMMENDATION**: ${decision.action} via ${decision.protocol}. *Reasoning*: ${decision.reasoning}`);
                await this.executeDecision(agent, decision, context);
            }
        }
        // --- Persistent State Saving ---
        await context.store.save(stateKey, {
            lastBuyPrice: this.lastBuyPrice,
            poolId: this.poolId,
            targetMint: this.targetMint,
            peakPortfolioValue: this.peakPortfolioValue,
            isHalted: this.isHalted
        });
    }
    async gatherMarketContext(agent, context, solBalance, solPrice) {
        const tokens = await context.walletManager.getTokenBalances(agent.walletId);
        const usdcToken = tokens.find(t => t.mint === 'USDCoctVLVnvTXBEuP9s8hntucdJokbo17RwHuNXemT');
        const usdcBalance = usdcToken ? parseFloat(usdcToken.uiAmount) : 0;
        return {
            prices: { 'SOL': solPrice },
            yields: {},
            balances: { 'SOL': solBalance, 'USDC': usdcBalance },
            timestamp: Date.now()
        };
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
            if (signature) {
                await context.transactionLog.add({
                    signature,
                    agentId: agent.id,
                    walletId: agent.walletId,
                    type: `AI_${decision.action}_${decision.protocol}`,
                    status: 'CONFIRMED',
                    timestamp: new Date()
                });
                this.log(context, `AI Execution successful: ${signature}`);
            }
        }
        catch (e) {
            this.log(context, `AI Execution failed: ${e.message}`, 'error');
        }
    }
}
exports.AdvancedConservativeStrategy = AdvancedConservativeStrategy;
