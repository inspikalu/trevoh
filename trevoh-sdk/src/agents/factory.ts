import { AgentConfig, StrategyType } from './types';
import crypto from 'crypto';

export class AgentFactory {
  static create(name: string, strategy: StrategyType): AgentConfig {
    return {
      id: crypto.randomUUID(),
      name,
      strategy,
      status: 'STOPPED',
      createdAt: new Date(),
    };
  }
}
