"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdvancedAggressiveStrategy = void 0;
const web3_js_1 = require("@solana/web3.js");
const client_1 = require("../protocols/pyth/client");
const reasoning_engine_1 = require("./reasoning-engine");
const strategy_config_1 = require("./strategy-config");
class AdvancedAggressiveStrategy {
    constructor(config) {
        this.name = 'Advanced Aggressive';
        this.description = 'Momentum trading & Breakouts. Buys heavily on upward momentum spikes, sells on downward momentum. Uses AI for idle capital management.';
        this.SOL_MINT = 'So11111111111111111111111111111111111111112';
        this.targetMint = null;
        this.poolId = null;
        // State tracked across ticks
        this.lastPrice = null;
        this.tokenBalance = 0;
        this.engine = null;
        this.entrySolCost = 0;
        this.isHalted = false;
        this.peakPortfolioValue = 0;
        this.config = { ...strategy_config_1.DEFAULT_STRATEGY_CONFIG.aggressive, ...config };
    }
    async ensureInitialized(context) {
        if (this.targetMint && this.poolId)
            return true;
        this.log(context, `Searching for high-liquidity trading opportunities on Raydium...`);
        try {
            const pools = await context.raydiumClient.getPools();
            // Find a high-liquidity SOL pool
            const solPool = pools
                .filter(p => (p.mintA?.address === this.SOL_MINT || p.mintB?.address === this.SOL_MINT) && p.tvl > 500)
                .sort((a, b) => b.tvl - a.tvl)[0];
            if (solPool) {
                if (!this.poolId) {
                    this.log(context, `Optimal pool identified: **${solPool.id.slice(0, 8)}...**. Monitoring for activity.`);
                }
                this.poolId = solPool.id;
                this.targetMint = solPool.mintA?.address === this.SOL_MINT ? solPool.mintB?.address : solPool.mintA?.address;
                return true;
            }
        }
        catch (e) {
            this.log(context, `Discovery failed. Reverting to primary liquidity pool.`, 'warn');
        }
        // Fallback if discovery fails (safety net for unreliable Devnet RPCs)
        this.poolId = 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM'; // SOL/USDC CLMM
        this.targetMint = 'USDCoctVLVnvTXBEuP9s8hntucdJokbo17RwHuNXemT'; // dUSDC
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
        if (savedState.lastPrice)
            this.lastPrice = savedState.lastPrice;
        if (savedState.poolId)
            this.poolId = savedState.poolId;
        if (savedState.targetMint)
            this.targetMint = savedState.targetMint;
        if (savedState.peakPortfolioValue)
            this.peakPortfolioValue = savedState.peakPortfolioValue;
        if (savedState.isHalted)
            this.isHalted = savedState.isHalted;
        if (savedState.entrySolCost)
            this.entrySolCost = savedState.entrySolCost;
        if (this.isHalted) {
            this.log(context, `**META-AWARENESS HALT**: Execution suspended due to excessive drawdown. Capital preservation active.`, 'warn');
            return;
        }
        if (!(await this.ensureInitialized(context)))
            return;
        if (!this.engine)
            this.engine = new reasoning_engine_1.ReasoningEngine(context.aiApiKey);
        const solBalance = await context.walletManager.getBalance(agent.walletId);
        const tokens = await context.walletManager.getTokenBalances(agent.walletId);
        const targetToken = tokens.find(t => t.mint === this.targetMint);
        this.tokenBalance = targetToken ? parseFloat(targetToken.uiAmount) : 0;
        // Fetch Pyth Prices
        const currentPythPrice = await context.pythClient.getLatestPrice(client_1.PythClient.SOL_USD_FEED_ID);
        if (!currentPythPrice) {
            this.log(context, `Unable to fetch Pyth oracle data. Skipping tick.`, 'warn');
            return;
        }
        // Confidence Check (Pyth Best Practice)
        const price = Number(currentPythPrice.price);
        const confidence = Number(currentPythPrice.conf);
        const confidenceRatio = confidence / Math.abs(price);
        if (confidenceRatio > 0.02) {
            this.log(context, `Pyth price confidence too wide (${(confidenceRatio * 100).toFixed(2)}%). Skipping tick.`, 'warn');
            return;
        }
        const currentPrice = client_1.PythClient.toUiPrice(currentPythPrice);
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
        if (this.lastPrice === null) {
            // First tick, just record price
            this.log(context, `Market analysis initialized at $${currentPrice.toFixed(2)}.`);
            this.lastPrice = currentPrice;
            // Save state and return
            await context.store.save(stateKey, {
                lastPrice: this.lastPrice,
                poolId: this.poolId,
                targetMint: this.targetMint,
                peakPortfolioValue: this.peakPortfolioValue,
                isHalted: this.isHalted,
                entrySolCost: this.entrySolCost
            });
            return;
        }
        // Momentum Calculation: % change since last tick
        const momentumPercent = ((currentPrice - this.lastPrice) / this.lastPrice) * 100;
        this.log(context, `Price: **$${currentPrice.toFixed(2)}** | Momentum: *${momentumPercent > 0 ? 'Positive' : 'Negative'}* (${momentumPercent.toFixed(4)}%)`);
        // Momentum Signal: Use Configurable Threshold
        if (momentumPercent > this.config.momentumBuyThreshold) {
            if (solBalance > 0.1) {
                this.log(context, `**UPWARD BREAKOUT DETECTED**. Initiating priority buy...`);
                try {
                    // Calculate position size as % of balance, leaving 0.05 SOL for gas
                    const safetyBuffer = 0.05 * 1000000000;
                    const totalLamports = solBalance * 1000000000;
                    const tradeLamports = Math.floor(Math.min(totalLamports * this.config.positionSizePercent, totalLamports - safetyBuffer));
                    const result = await context.raydiumClient.swap(context.keypair, this.poolId, new web3_js_1.PublicKey(this.SOL_MINT), new web3_js_1.PublicKey(this.targetMint), tradeLamports.toString(), '0');
                    await context.transactionLog.add({
                        signature: result.signature,
                        agentId: agent.id,
                        walletId: agent.walletId,
                        type: 'STRATEGY_BREAKOUT_BUY',
                        status: 'CONFIRMED',
                        timestamp: new Date()
                    });
                    this.entrySolCost += (tradeLamports / 1000000000);
                    this.log(context, `**TRADE CONFIRMED**: Breakout purchase executed. Entry SOL Cost updated to ${this.entrySolCost.toFixed(6)} SOL. Tx: \`${result.signature}\``);
                }
                catch (e) {
                    this.log(context, `Buy failed: ${e.message}`, 'error');
                }
            }
            else {
                this.log(context, `🚀 Upside breakout detected, but insufficient SOL balance for heavy position.\n\n**Fund this wallet:** \`${agent.walletId}\``, 'warn');
            }
        }
        else if (momentumPercent < this.config.momentumSellThreshold && this.tokenBalance > 0) {
            // PROPRIETARY BOUNTY FIX: Strictly Enforce Profitability Constraint
            // Estimate the SOL out by using the Pyth SOL/USD price against the token balance (assuming Devnet fallback USDC).
            const estimatedSolOut = this.tokenBalance / currentPrice;
            const profitMargin = 0.02; // Increased to 0.02 SOL buffer for Raydium network fees & slippage
            if (this.entrySolCost > 0 && estimatedSolOut <= (this.entrySolCost + profitMargin)) {
                this.log(context, `💎 **DIAMOND HANDING**: Sell signal blocked. Estimated output (${estimatedSolOut.toFixed(5)} SOL) is lower than entry cost (${this.entrySolCost.toFixed(5)} SOL) + mandatory profit margin. Waiting for upside.`);
            }
            else {
                this.log(context, `**TREND REVERSAL**: Liquidating position to secure profitable capital (Est. ${estimatedSolOut.toFixed(5)} SOL out).`);
                try {
                    const amountIn = (this.tokenBalance * Math.pow(10, 6)).toFixed(0);
                    const result = await context.raydiumClient.swap(context.keypair, this.poolId, new web3_js_1.PublicKey(this.targetMint), new web3_js_1.PublicKey(this.SOL_MINT), amountIn, '0');
                    await context.transactionLog.add({
                        signature: result.signature,
                        agentId: agent.id,
                        walletId: agent.walletId,
                        type: 'STRATEGY_MOMENTUM_DUMP',
                        status: 'CONFIRMED',
                        timestamp: new Date()
                    });
                    this.entrySolCost = 0; // Reset entry cost on complete dump
                    this.log(context, `**PROFITABLE LIQUIDATION COMPLETE**. Standing by for next market opportunity. Tx: \`${result.signature}\``);
                }
                catch (e) {
                    this.log(context, `Dump failed: ${e.message}`, 'error');
                }
            }
        }
        else {
            this.log(context, `Momentum neutral (${momentumPercent.toFixed(4)}%). Standing by for breakout signal...`);
            this.log(context, `Consulting AI engine for yield opportunities...`);
            const marketContext = await this.gatherMarketContext(agent, context, solBalance, currentPrice);
            const decision = await this.engine.analyze(marketContext);
            if (decision.action !== 'WAIT') {
                this.log(context, `**AI RECOMMENDATION**: ${decision.action} via ${decision.protocol}. *Reasoning*: ${decision.reasoning}`);
                await this.executeDecision(agent, decision, context);
            }
        }
        // Update tracker for next tick
        this.lastPrice = currentPrice;
        // --- Persistent State Saving ---
        await context.store.save(stateKey, {
            lastPrice: this.lastPrice,
            poolId: this.poolId,
            targetMint: this.targetMint,
            peakPortfolioValue: this.peakPortfolioValue,
            isHalted: this.isHalted,
            entrySolCost: this.entrySolCost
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
                // Resolve mint addresses (AI might return 'SOL' or 'USDC' instead of full mints)
                const inputMintStr = decision.params.inputMint === 'SOL' ? this.SOL_MINT : (decision.params.inputMint === 'USDC' ? this.targetMint : decision.params.inputMint);
                const outputMintStr = decision.params.outputMint === 'SOL' ? this.SOL_MINT : (decision.params.outputMint === 'USDC' ? this.targetMint : decision.params.outputMint);
                const result = await context.raydiumClient.swap(context.keypair, decision.params.poolId || this.poolId, new web3_js_1.PublicKey(inputMintStr), new web3_js_1.PublicKey(outputMintStr), decision.params.amount, '0');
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
                console.log(`[Strategy:${this.name}] AI Execution successful: ${signature}`);
            }
        }
        catch (e) {
            console.error(`[Strategy:${this.name}] AI Execution failed: ${e.message}`);
        }
    }
}
exports.AdvancedAggressiveStrategy = AdvancedAggressiveStrategy;
