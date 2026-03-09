import { AgentConfig, StrategyType } from './types';
export declare class AgentFactory {
    static create(name: string, strategy: StrategyType): AgentConfig;
}
