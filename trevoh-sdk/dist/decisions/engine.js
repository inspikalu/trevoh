"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DecisionEngine = void 0;
class DecisionEngine {
    async evaluate(agent, marketData) {
        const { strategy } = agent;
        // Simple mock logic for demonstration
        if (strategy === 'AGGRESSIVE') {
            return {
                type: 'SWAP',
                protocol: 'JUPITER',
                params: { inputMint: 'SOL', outputMint: 'USDC', amount: '100000000' },
                confidence: 0.85
            };
        }
        else if (strategy === 'CONSERVATIVE') {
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
    async getConfidence(agentId, action) {
        return action.confidence;
    }
}
exports.DecisionEngine = DecisionEngine;
