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
    const clmmInfo = await raydium.clmm.getPoolInfoFromRpc(poolId);
    console.log('CLMM Info keys:', Object.keys(clmmInfo));
    if (clmmInfo.poolKeys) {
        console.log('PoolKeys sample:', Object.keys(clmmInfo.poolKeys).slice(0, 5));
    }
}
main().catch(console.error);
