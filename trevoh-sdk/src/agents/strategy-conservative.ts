import { AgentConfig } from './types';
import { Strategy, StrategyContext, MarketContext } from './strategy';
import { PublicKey } from '@solana/web3.js';
import { PythClient } from '../protocols/pyth/client';
import { ReasoningEngine, ReasoningResult } from './reasoning-engine';
import { ConservativeConfig, DEFAULT_STRATEGY_CONFIG } from './strategy-config';

export class AdvancedConservativeStrategy implements Strategy {
  name = 'Advanced Conservative';
  description = 'Trend-following DCA with stop-loss. Uses AI for yield optimization when not actively buying.';

  private readonly SOL_MINT = 'So11111111111111111111111111111111111111112';
  private targetMint: string | null = null;
  private poolId: string | null = null;
  private engine: ReasoningEngine | null = null;

  // State tracked in memory across ticks
  private lastBuyPrice: number | null = null;
  private tokenBalance: number = 0;

  private isHalted: boolean = false;
  private peakPortfolioValue: number = 0;
  private config: ConservativeConfig;

  constructor(config?: Partial<ConservativeConfig>) {
    this.config = { ...DEFAULT_STRATEGY_CONFIG.conservative, ...config };
  }

  private async ensureInitialized(context: StrategyContext): Promise<boolean> {
    if (this.targetMint && this.poolId) return true;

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
    } catch (e: any) {
      this.log(context, `Discovery failed. Reverting to primary stable pool.`, 'warn');
    }

    // Default to a known stable devnet pair if discovery fails
    this.poolId = 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM';
    this.targetMint = 'USDCoctVLVnvTXBEuP9s8hntucdJokbo17RwHuNXemT';
    return true;
  }

  private log(ctx: StrategyContext, msg: string, level: 'info' | 'warn' | 'error' = 'info') {
    const formatted = `[Strategy:${this.name}] ${msg}`;
    if (ctx.logger) {
      if (level === 'error') ctx.logger.error?.(formatted);
      else if (level === 'warn') ctx.logger.warn?.(formatted);
      else ctx.logger.info(formatted);
    } else {
      if (level === 'error') console.error(formatted);
      else if (level === 'warn') console.warn(formatted);
      else console.log(formatted);
    }
  }

  async tick(agent: AgentConfig, context: StrategyContext): Promise<void> {
    // --- Persistent State Loading ---
    const stateKey = `state_${this.name}_${agent.id}`;
    const savedState = await context.store.load(stateKey) || {};
    if (savedState.lastBuyPrice) this.lastBuyPrice = savedState.lastBuyPrice;
    if (savedState.poolId) this.poolId = savedState.poolId;
    if (savedState.targetMint) this.targetMint = savedState.targetMint;
    if (savedState.peakPortfolioValue) this.peakPortfolioValue = savedState.peakPortfolioValue;
    if (savedState.isHalted) this.isHalted = savedState.isHalted;

    if (this.isHalted) {
      this.log(context, `**META-AWARENESS HALT**: Execution suspended due to excessive drawdown. Capital preservation active.`, 'warn');
      return;
    }

    if (!(await this.ensureInitialized(context))) return;
    if (!this.engine) this.engine = new ReasoningEngine(context.aiApiKey);

    const solBalance = await context.walletManager.getBalance(agent.walletId!);
    // Simple state tracking for demo purposes. In production, this would read from the agent's persisted state.
    const tokens = await context.walletManager.getTokenBalances(agent.walletId!);
    const targetToken = tokens.find(t => t.mint === this.targetMint);
    this.tokenBalance = targetToken ? parseFloat(targetToken.uiAmount) : 0;

    // Fetch Pyth Prices
    const currentPythPrice = await context.pythClient.getLatestPrice(PythClient.SOL_USD_FEED_ID);
    const emaPythPrice = await context.pythClient.getLatestEMAPrice(PythClient.SOL_USD_FEED_ID);

    if (!currentPythPrice || !emaPythPrice) {
      this.log(context, `Unable to fetch Pyth oracle data. Skipping tick.`, 'warn');
      return;
    }

    const currentPrice = PythClient.toUiPrice(currentPythPrice);
    const emaPrice = PythClient.toUiPrice(emaPythPrice);
    const trendIsUp = currentPrice > emaPrice;

    // --- Meta-Awareness Portfolio Tracking ---
    const currentPortfolioValue = (solBalance * currentPrice) + this.tokenBalance;
    
    if (currentPortfolioValue > this.peakPortfolioValue) {
      if (this.peakPortfolioValue === 0) {
         this.log(context, `Portfolio tracking initialized. Starting balance: **$${currentPortfolioValue.toFixed(2)}**.`);
      }
      this.peakPortfolioValue = currentPortfolioValue;
    } else if (this.peakPortfolioValue > 0 && currentPortfolioValue < this.peakPortfolioValue * (1 - this.config.drawdownHaltThreshold)) { // Use Configurable Drawdown
      this.log(context, `**DRAWDOWN ALERT**: Portfolio value has declined ${(this.config.drawdownHaltThreshold * 100).toFixed(0)}% from peak ($${this.peakPortfolioValue.toFixed(2)}). Automated halt triggered for capital protection.`, 'error');
      this.isHalted = true;
      await context.transactionLog.add({
        signature: 'SYSTEM_HALT',
        agentId: agent.id,
        walletId: agent.walletId!,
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
          const result = await context.raydiumClient.swap(
            context.keypair,
            this.poolId!,
            new PublicKey(this.targetMint!),
            new PublicKey(this.SOL_MINT),
            amountIn,
             '0'
          );
          await context.transactionLog.add({
            signature: result.signature,
            agentId: agent.id,
            walletId: agent.walletId!,
            type: 'STRATEGY_STOP_LOSS',
            status: 'CONFIRMED',
            timestamp: new Date()
          });
          this.lastBuyPrice = null; // Reset
          this.log(context, `**LIQUIDATION COMPLETE**: Position sold to mitigate further losses. Tx: \`${result.signature}\``);
          return; // Skip buying if we just stopped out
        } catch (e: any) {
           this.log(context, `Stop loss failed: ${e.message}`, 'error');
        }
      }
    }

    // Trend Following DCA: Buy if trend is UP and we have enough SOL
    if (trendIsUp && solBalance > this.config.dcaMinBalanceSol) {
      this.log(context, `**BULLISH TREND DETECTED**. Initiating DCA-entry purchase...`);
      try {
        // Calculate position size as % of balance
        const totalLamports = solBalance * 1_000_000_000;
        const tradeLamports = Math.floor(totalLamports * this.config.dcaPositionSizePercent);

        const result = await context.raydiumClient.swap(
          context.keypair,
          this.poolId!,
          new PublicKey(this.SOL_MINT),
          new PublicKey(this.targetMint!),
          tradeLamports.toString(),
          '0'
        );

        await context.transactionLog.add({
          signature: result.signature,
          agentId: agent.id,
          walletId: agent.walletId!,
          type: 'STRATEGY_DCA_BUY',
          status: 'CONFIRMED',
          timestamp: new Date()
        });
        
        this.lastBuyPrice = currentPrice; // Update tracker
        this.log(context, `**TRADE CONFIRMED**: DCA Buy executed at $${currentPrice.toFixed(2)}. Tx: \`${result.signature}\``);
      } catch (e: any) {
        this.log(context, `Buy failed: ${e.message}`, 'error');
      }
    } else if (trendIsUp) {
       this.log(context, `📉 **DCA OPPORTUNITY**: Bullish trend detected, but insufficient SOL balance.\n\n**Fund this wallet:** \`${agent.walletId}\``, 'warn');
    } else {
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

  private async gatherMarketContext(agent: AgentConfig, context: StrategyContext, solBalance: number, solPrice: number): Promise<MarketContext> {
    const tokens = await context.walletManager.getTokenBalances(agent.walletId!);
    const usdcToken = tokens.find(t => t.mint === 'USDCoctVLVnvTXBEuP9s8hntucdJokbo17RwHuNXemT');
    const usdcBalance = usdcToken ? parseFloat(usdcToken.uiAmount) : 0;
    
    return {
      prices: { 'SOL': solPrice },
      yields: {},
      balances: { 'SOL': solBalance, 'USDC': usdcBalance },
      timestamp: Date.now()
    };
  }

  private async executeDecision(agent: AgentConfig, decision: ReasoningResult, context: StrategyContext): Promise<void> {
    try {
      let signature = '';
      if (decision.action === 'STAKE' && decision.protocol === 'KAMINO') {
        const result = await context.kaminoClient.supply(
          context.keypair,
          new PublicKey(decision.params.mint),
          decision.params.amount
        );
        signature = result.signature;
      } else if ((decision.action === 'BUY' || decision.action === 'SELL') && decision.protocol === 'RAYDIUM') {
         const result = await context.raydiumClient.swap(
           context.keypair,
           decision.params.poolId,
           new PublicKey(decision.params.inputMint),
           new PublicKey(decision.params.outputMint),
           decision.params.amount,
           '0'
         );
         signature = result.signature;
      }

      if (signature) {
        await context.transactionLog.add({
          signature,
          agentId: agent.id,
          walletId: agent.walletId!,
          type: `AI_${decision.action}_${decision.protocol}`,
          status: 'CONFIRMED',
          timestamp: new Date()
        });
        this.log(context, `AI Execution successful: ${signature}`);
      }
    } catch (e: any) {
      this.log(context, `AI Execution failed: ${e.message}`, 'error');
    }
  }
}
