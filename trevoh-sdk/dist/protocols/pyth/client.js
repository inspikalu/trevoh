"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PythClient = void 0;
const hermes_client_1 = require("@pythnetwork/hermes-client");
class PythClient {
    constructor(endpoint = 'https://hermes.pyth.network') {
        this.client = new hermes_client_1.HermesClient(endpoint);
    }
    /**
     * Fetches the latest price update for a given feed ID.
     */
    async getLatestPrice(feedId) {
        try {
            const updates = await this.client.getLatestPriceUpdates([feedId], { parsed: true });
            if (updates && updates.parsed && updates.parsed.length > 0) {
                const update = updates.parsed[0];
                if (update.price) {
                    const priceData = update.price;
                    return {
                        price: Number(priceData.price),
                        conf: Number(priceData.conf),
                        expo: priceData.expo,
                        publishTime: Number(priceData.publish_time || priceData.publishTime)
                    };
                }
            }
            return null;
        }
        catch (error) {
            console.error(`Pyth API Error fetching price: ${error.message}`);
            return null;
        }
    }
    /**
     * Fetches the latest EMA (Exponential Moving Average) price update.
     */
    async getLatestEMAPrice(feedId) {
        try {
            const updates = await this.client.getLatestPriceUpdates([feedId], { parsed: true });
            if (updates && updates.parsed && updates.parsed.length > 0) {
                const update = updates.parsed[0];
                const emaData = update.ema_price || update.emaPrice;
                if (emaData) {
                    return {
                        price: Number(emaData.price),
                        conf: Number(emaData.conf),
                        expo: emaData.expo,
                        publishTime: Number(emaData.publish_time || emaData.publishTime)
                    };
                }
            }
            return null;
        }
        catch (error) {
            console.error(`Pyth API Error fetching EMA price: ${error.message}`);
            return null;
        }
    }
    /**
     * Helper to convert raw PythPrice to a human-readable float.
     */
    static toUiPrice(price) {
        return price.price * Math.pow(10, price.expo);
    }
}
exports.PythClient = PythClient;
// SOL/USD Feed ID
PythClient.SOL_USD_FEED_ID = '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d';
