import { AgentConfig, StrategyType } from '../agents/types';

export interface DecisionAction {
  type: 'SWAP' | 'ADD_LIQUIDITY' | 'REMOVE_LIQUIDITY' | 'SUPPLY' | 'WITHDRAW' | 'NONE';
  protocol: 'JUPITER' | 'RAYDIUM' | 'KAMINO';
  params: any;
  confidence: number;
}

export class DecisionEngine {
  async evaluate(agent: AgentConfig, marketData: any): Promise<DecisionAction> {
    const { strategy } = agent;
    
    // Simple mock logic for demonstration
    if (strategy === 'AGGRESSIVE') {
      return {
        type: 'SWAP',
        protocol: 'JUPITER',
        params: { inputMint: 'SOL', outputMint: 'USDC', amount: '100000000' },
        confidence: 0.85
      };
    } else if (strategy === 'CONSERVATIVE') {
      return {
        type: 'SUPPLY',
        protocol: 'KAMINO',
        params: { poolId: 'SOL_MAIN', amount: '50000000' },
        confidence: 0.95
      };
    }
    
    return {
      type: 'NONE',
      protocol: 'JUPITER', // Default
      params: {},
      confidence: 0
    };
  }

  async getConfidence(agentId: string, action: DecisionAction): Promise<number> {
    return action.confidence;
  }
}
