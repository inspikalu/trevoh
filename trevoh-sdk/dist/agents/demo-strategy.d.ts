import { AgentConfig } from './types';
import { Strategy, StrategyContext } from './strategy';
export declare class HighFrequencyDemoStrategy implements Strategy {
    name: string;
    description: string;
    private readonly SOL_MINT;
    private targetMint;
    private poolId;
    private isBuying;
    private ensureInitialized;
    tick(agent: AgentConfig, context: StrategyContext): Promise<void>;
}
