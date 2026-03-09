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
    console.log('Liquidity methods:', Object.keys(raydium.liquidity || {}));
    if (raydium.liquidity) {
        // @ts-ignore
        console.log('Liquidity.swap params:', raydium.liquidity.swap.toString().split(')')[0] + ')');
    }
}
main().catch(console.error);
