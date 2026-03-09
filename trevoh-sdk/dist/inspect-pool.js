"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const web3_js_1 = require("@solana/web3.js");
const raydium_sdk_v2_1 = require("@raydium-io/raydium-sdk-v2");
async function main() {
    const connection = new web3_js_1.Connection('https://api.devnet.solana.com');
    const raydium = await raydium_sdk_v2_1.Raydium.load({
        connection,
        cluster: 'devnet',
        disableLoadToken: true,
    });
    const poolId = 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM';
    console.log(`Fetching pool info for ${poolId}...`);
    try {
        const poolData = await raydium.api.fetchPoolById({ ids: poolId });
        console.log('Pool details:', JSON.stringify(poolData[0], null, 2));
    }
    catch (e) {
        console.error('Fetch failed:', e.message);
    }
}
main().catch(console.error);
