import { AgentConfig } from './types';
import { EventEmitter } from '../events/emitter';
import { Store } from '../storage/store';
import { AgentExecutor } from './executor';
import { Strategy } from './strategy';
import { WalletManager } from '../wallet/manager';
import { RaydiumClient } from '../protocols/raydium/client';
import { JupiterClient } from '../protocols/jupiter/client';
import { KaminoClient } from '../protocols/kamino/client';
import { PythClient } from '../protocols/pyth/client';
import { TransactionLog } from '../storage/transaction-log';

export class AgentOrchestrator {
  private agents: Map<string, AgentConfig> = new Map();
  private executors: Map<string, AgentExecutor> = new Map();
  private events: EventEmitter;
  private store?: Store;

  constructor(events: EventEmitter, store?: Store) {
    this.events = events;
    this.store = store;
  }

  async loadAgents(): Promise<void> {
    if (!this.store) return;
    const savedAgents = await this.store.load('agents');
    if (savedAgents && Array.isArray(savedAgents)) {
      savedAgents.forEach((agent: AgentConfig) => {
        this.agents.set(agent.id, agent);
      });
    }
  }

  private async persist(): Promise<void> {
    if (!this.store) return;
    await this.store.save('agents', Array.from(this.agents.values()));
  }

  async register(agent: AgentConfig): Promise<void> {
    this.agents.set(agent.id, agent);
    await this.persist();
    this.events.emit('agent:created', agent);
  }

  get(id: string): AgentConfig | undefined {
    return this.agents.get(id);
  }

  list(): AgentConfig[] {
    return Array.from(this.agents.values());
  }

  async updateStatus(id: string, status: AgentConfig['status']): Promise<boolean> {
    const agent = this.agents.get(id);
    if (!agent) return false;
    
    const oldStatus = agent.status;
    agent.status = status;
    await this.persist();
    this.events.emit(`agent:${status.toLowerCase()}`, { id, name: agent.name, oldStatus });
    return true;
  }

  async assignWallet(agentId: string, walletId: string): Promise<boolean> {
    const agent = this.agents.get(agentId);
    if (!agent) return false;
    
    agent.walletId = walletId;
    await this.persist();
    this.events.emit('agent:walletAssigned', { agentId, walletId });
    return true;
  }

  async startAgent(
    id: string, 
    strategy: Strategy,
    walletManager: WalletManager,
    raydiumClient: RaydiumClient,
    jupiterClient: JupiterClient,
    kaminoClient: KaminoClient,
    pythClient: PythClient,
    transactionLog: TransactionLog,
    password: string,
    intervalMs?: number,
    aiApiKey?: string
  ): Promise<boolean> {
    const agent = this.agents.get(id);
    if (!agent || !agent.walletId) return false;

    try {
      const keypair = await walletManager.getDecryptedKeypair(agent.walletId, password);
      
      const executor = new AgentExecutor(
        agent,
        strategy,
        keypair,
        walletManager,
        raydiumClient,
        jupiterClient,
        kaminoClient,
        pythClient,
        transactionLog,
        this.store!,
        this.events,
        aiApiKey
      );

      executor.start(intervalMs);
      this.executors.set(id, executor);
      
      await this.updateStatus(id, 'RUNNING');
      return true;
    } catch (e) {
      console.error(`Failed to start agent ${id}:`, e);
      return false;
    }
  }

  async stopAgent(id: string): Promise<boolean> {
    const executor = this.executors.get(id);
    if (executor) {
      executor.stop();
      this.executors.delete(id);
    }
    return await this.updateStatus(id, 'STOPPED');
  }
}


