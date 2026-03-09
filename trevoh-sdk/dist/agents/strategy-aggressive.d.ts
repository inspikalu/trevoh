import { AgentConfig } from './types';
import { Strategy, StrategyContext } from './strategy';
import { AggressiveConfig } from './strategy-config';
export declare class AdvancedAggressiveStrategy implements Strategy {
    name: string;
    description: string;
    private readonly SOL_MINT;
    private targetMint;
    private poolId;
    private lastPrice;
    private tokenBalance;
    private engine;
    private entrySolCost;
    private isHalted;
    private peakPortfolioValue;
    private config;
    constructor(config?: Partial<AggressiveConfig>);
    private ensureInitialized;
    private log;
    tick(agent: AgentConfig, context: StrategyContext): Promise<void>;
    private gatherMarketContext;
    private executeDecision;
}
