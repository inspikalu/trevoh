import { AgentConfig } from './types';
import { Strategy, StrategyContext } from './strategy';
export declare class LLMReasoningStrategy implements Strategy {
    name: string;
    description: string;
    private engine;
    tick(agent: AgentConfig, context: StrategyContext): Promise<void>;
    private gatherMarketContext;
    private validateConstraints;
    private executeDecision;
}
