"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const web3_js_1 = require("@solana/web3.js");
const raydium_sdk_v2_1 = require("@raydium-io/raydium-sdk-v2");
async function inspectClmmTickData() {
    const connection = new web3_js_1.Connection('https://api.devnet.solana.com');
    const poolId = 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM';
    console.log('Loading Raydium...');
    const raydium = await raydium_sdk_v2_1.Raydium.load({
        connection,
        cluster: 'devnet',
        disableLoadToken: true,
    });
    console.log('Fetching CLMM info...');
    const clmmInfo = await raydium.clmm.getPoolInfoFromRpc(poolId);
    console.log('--- clmmInfo Structure ---');
    console.log('Keys:', Object.keys(clmmInfo));
    console.log('tickData keys:', Object.keys(clmmInfo.tickData));
    const poolTickData = clmmInfo.tickData[poolId];
    console.log(`tickData[${poolId}] keys:`, poolTickData ? Object.keys(poolTickData) : 'UNDEFINED');
    if (poolTickData) {
        const startIndex = Object.keys(poolTickData)[0];
        console.log(`Sample tickData[${poolId}][${startIndex}]:`, poolTickData[startIndex]);
    }
}
inspectClmmTickData().catch(console.error);
