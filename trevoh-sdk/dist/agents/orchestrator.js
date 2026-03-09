"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentOrchestrator = void 0;
const executor_1 = require("./executor");
class AgentOrchestrator {
    constructor(events, store) {
        this.agents = new Map();
        this.executors = new Map();
        this.events = events;
        this.store = store;
    }
    async loadAgents() {
        if (!this.store)
            return;
        const savedAgents = await this.store.load('agents');
        if (savedAgents && Array.isArray(savedAgents)) {
            savedAgents.forEach((agent) => {
                this.agents.set(agent.id, agent);
            });
        }
    }
    async persist() {
        if (!this.store)
            return;
        await this.store.save('agents', Array.from(this.agents.values()));
    }
    async register(agent) {
        this.agents.set(agent.id, agent);
        await this.persist();
        this.events.emit('agent:created', agent);
    }
    get(id) {
        return this.agents.get(id);
    }
    list() {
        return Array.from(this.agents.values());
    }
    async updateStatus(id, status) {
        const agent = this.agents.get(id);
        if (!agent)
            return false;
        const oldStatus = agent.status;
        agent.status = status;
        await this.persist();
        this.events.emit(`agent:${status.toLowerCase()}`, { id, name: agent.name, oldStatus });
        return true;
    }
    async assignWallet(agentId, walletId) {
        const agent = this.agents.get(agentId);
        if (!agent)
            return false;
        agent.walletId = walletId;
        await this.persist();
        this.events.emit('agent:walletAssigned', { agentId, walletId });
        return true;
    }
    async startAgent(id, strategy, walletManager, raydiumClient, jupiterClient, kaminoClient, pythClient, transactionLog, password, intervalMs, aiApiKey) {
        const agent = this.agents.get(id);
        if (!agent || !agent.walletId)
            return false;
        try {
            const keypair = await walletManager.getDecryptedKeypair(agent.walletId, password);
            const executor = new executor_1.AgentExecutor(agent, strategy, keypair, walletManager, raydiumClient, jupiterClient, kaminoClient, pythClient, transactionLog, this.store, this.events, aiApiKey);
            executor.start(intervalMs);
            this.executors.set(id, executor);
            await this.updateStatus(id, 'RUNNING');
            return true;
        }
        catch (e) {
            console.error(`Failed to start agent ${id}:`, e);
            return false;
        }
    }
    async stopAgent(id) {
        const executor = this.executors.get(id);
        if (executor) {
            executor.stop();
            this.executors.delete(id);
        }
        return await this.updateStatus(id, 'STOPPED');
    }
}
exports.AgentOrchestrator = AgentOrchestrator;
