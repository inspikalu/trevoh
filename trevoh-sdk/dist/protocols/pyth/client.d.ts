export interface PythPrice {
    price: number;
    conf: number;
    expo: number;
    publishTime: number;
}
export declare class PythClient {
    private client;
    static readonly SOL_USD_FEED_ID = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
    constructor(endpoint?: string);
    /**
     * Fetches the latest price update for a given feed ID.
     */
    getLatestPrice(feedId: string): Promise<PythPrice | null>;
    /**
     * Fetches the latest EMA (Exponential Moving Average) price update.
     */
    getLatestEMAPrice(feedId: string): Promise<PythPrice | null>;
    /**
     * Helper to convert raw PythPrice to a human-readable float.
     */
    static toUiPrice(price: PythPrice): number;
}
