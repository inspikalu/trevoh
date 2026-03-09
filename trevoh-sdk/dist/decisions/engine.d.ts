import { AgentConfig } from '../agents/types';
export interface DecisionAction {
    type: 'SWAP' | 'ADD_LIQUIDITY' | 'REMOVE_LIQUIDITY' | 'SUPPLY' | 'WITHDRAW' | 'NONE';
    protocol: 'JUPITER' | 'RAYDIUM' | 'KAMINO';
    params: any;
    confidence: number;
}
export declare class DecisionEngine {
    evaluate(agent: AgentConfig, marketData: any): Promise<DecisionAction>;
    getConfidence(agentId: string, action: DecisionAction): Promise<number>;
}
