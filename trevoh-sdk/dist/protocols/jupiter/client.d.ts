import { Connection } from '@solana/web3.js';
export declare class JupiterClient {
    private apiUrl;
    private connection;
    constructor(connection: Connection);
    getQuote(inputMint: string, outputMint: string, amount: string, slippageBps?: number): Promise<any>;
    getSwapTransaction(quoteResponse: any, userPublicKey: string): Promise<any>;
}
