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
    console.log('CLMM methods:', Object.keys(raydium.clmm || {}));
    if (raydium.clmm) {
        // @ts-ignore
        console.log('CLMM.swap params:', raydium.clmm.swap.toString().split(')')[0] + ')');
    }
}
main().catch(console.error);
