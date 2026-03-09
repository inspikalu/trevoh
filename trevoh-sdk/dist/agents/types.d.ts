export type AgentStatus = 'STOPPED' | 'RUNNING' | 'PAUSED';
export type StrategyType = 'CONSERVATIVE' | 'AGGRESSIVE' | 'CUSTOM' | 'LLM_REASONING' | 'DEMO';
export interface AgentConfig {
    id: string;
    name: string;
    strategy: StrategyType;
    walletId?: string;
    status: AgentStatus;
    createdAt: Date;
}
export interface Transaction {
    signature: string;
    agentId?: string;
    walletId: string;
    type: string;
    amount?: string;
    token?: string;
    status: 'PENDING' | 'CONFIRMED' | 'FAILED';
    timestamp: Date;
}
