"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.JupiterClient = void 0;
class JupiterClient {
    constructor(connection) {
        this.apiUrl = 'https://api.jup.ag/swap/v1';
        this.connection = connection;
    }
    async getQuote(inputMint, outputMint, amount, slippageBps = 50) {
        if (this.connection.rpcEndpoint.includes('devnet')) {
            return { info: 'Jupiter quotes are mainnet-only. Skipping on Devnet.' };
        }
        const url = `${this.apiUrl}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${slippageBps}`;
        const response = await fetch(url);
        if (!response.ok)
            throw new Error(`Jupiter quote failed: ${response.statusText}`);
        return response.json();
    }
    async getSwapTransaction(quoteResponse, userPublicKey) {
        const url = `${this.apiUrl}/swap`;
        const body = JSON.stringify({
            quoteResponse,
            userPublicKey,
            wrapAndUnwrapSol: true,
        });
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body
        });
        if (!response.ok)
            throw new Error(`Jupiter swap failed: ${response.statusText}`);
        return response.json();
    }
}
exports.JupiterClient = JupiterClient;
