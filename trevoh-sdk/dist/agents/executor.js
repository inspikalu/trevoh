"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentExecutor = void 0;
class AgentExecutor {
    constructor(agent, strategy, keypair, walletManager, raydiumClient, jupiterClient, kaminoClient, pythClient, transactionLog, store, events, aiApiKey) {
        this.interval = null;
        this.isRunning = false;
        this.isTickRunning = false; // Concurrent tick guard
        this.agent = agent;
        this.strategy = strategy;
        this.events = events;
        this.context = {
            walletManager,
            raydiumClient,
            jupiterClient,
            kaminoClient,
            pythClient,
            transactionLog,
            store,
            keypair,
            aiApiKey
        };
    }
    start(intervalMs = 5000) {
        if (this.isRunning)
            return;
        this.isRunning = true;
        console.log(`[Executor] Starting agent ${this.agent.name} with strategy ${this.strategy.name}...`);
        // Initial tick
        this.tick();
        this.interval = setInterval(() => this.tick(), intervalMs);
    }
    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
        this.isRunning = false;
        console.log(`[Executor] Stopped agent ${this.agent.name}.`);
    }
    async tick() {
        if (this.isTickRunning) {
            console.warn(`[Executor] Skipping tick for ${this.agent.name} — previous tick still running.`);
            return;
        }
        this.isTickRunning = true;
        try {
            await this.strategy.tick(this.agent, this.context);
        }
        catch (e) {
            console.error(`[Executor] Error in agent ${this.agent.name} tick: ${e.message}`);
        }
        finally {
            this.isTickRunning = false;
        }
    }
}
exports.AgentExecutor = AgentExecutor;
