import { AgentConfig } from './types';
import { Strategy, StrategyContext } from './strategy';
import { ConservativeConfig } from './strategy-config';
export declare class AdvancedConservativeStrategy implements Strategy {
    name: string;
    description: string;
    private readonly SOL_MINT;
    private targetMint;
    private poolId;
    private engine;
    private lastBuyPrice;
    private tokenBalance;
    private isHalted;
    private peakPortfolioValue;
    private config;
    constructor(config?: Partial<ConservativeConfig>);
    private ensureInitialized;
    private log;
    tick(agent: AgentConfig, context: StrategyContext): Promise<void>;
    private gatherMarketContext;
    private executeDecision;
}
