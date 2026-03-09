"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const web3_js_1 = require("@solana/web3.js");
const raydium_sdk_v2_1 = require("@raydium-io/raydium-sdk-v2");
async function main() {
    const connection = new web3_js_1.Connection('https://api.devnet.solana.com');
    console.log('Fetching Raydium pools on devnet...');
    const raydium = await raydium_sdk_v2_1.Raydium.load({
        connection,
        cluster: 'devnet',
        disableLoadToken: true,
    });
    const poolList = await raydium.api.getPoolList({
        pageSize: 20,
        page: 1,
    });
    console.log(`Found ${poolList.data.length} pools.`);
    for (const pool of poolList.data) {
        console.log(`- Pool ID: ${pool.id}`);
        console.log(`  Type: ${pool.programId}`);
        console.log(`  TVL: ${pool.tvl}`);
        console.log(`  MintA: ${pool.mintA?.address}`);
        console.log(`  MintB: ${pool.mintB?.address}`);
        console.log('---');
    }
}
main().catch(console.error);
