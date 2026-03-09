import { MarketContext, DecisionConstraint } from './strategy';
export interface ReasoningResult {
    action: 'BUY' | 'SELL' | 'STAKE' | 'UNSTAKE' | 'WAIT';
    protocol: 'RAYDIUM' | 'KAMINO' | 'JUPITER';
    params: Record<string, any>;
    constraints: DecisionConstraint;
    reasoning: string;
}
export declare class ReasoningEngine {
    private groq?;
    constructor(apiKey?: string);
    analyze(context: MarketContext): Promise<ReasoningResult>;
    private performAnalysis;
    private simulateReasoning;
}
