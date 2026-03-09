"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const web3_js_1 = require("@solana/web3.js");
const raydium_sdk_v2_1 = require("@raydium-io/raydium-sdk-v2");
const bn_js_1 = __importDefault(require("bn.js"));
async function main() {
    const connection = new web3_js_1.Connection('https://api.devnet.solana.com');
    const owner = web3_js_1.Keypair.generate(); // Dummy owner
    const raydium = await raydium_sdk_v2_1.Raydium.load({
        connection,
        owner,
        cluster: 'devnet',
        disableLoadToken: true,
    });
    const poolId = 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM';
    const clmmInfo = await raydium.clmm.getPoolInfoFromRpc(poolId);
    console.log('Attempting CLMM swap...');
    try {
        const { execute } = await raydium.clmm.swap({
            poolInfo: clmmInfo.poolInfo,
            poolKeys: clmmInfo.poolKeys,
            inputMint: new web3_js_1.PublicKey('So11111111111111111111111111111111111111112'),
            amountIn: new bn_js_1.default(1000000),
            amountOutMin: new bn_js_1.default(0),
            observationId: clmmInfo.poolInfo.observationId,
            ownerInfo: { useSOLBalance: true },
            remainingAccounts: [],
            txVersion: raydium_sdk_v2_1.TxVersion.V0,
        });
        console.log('Swap call success');
    }
    catch (e) {
        console.error('Swap call failed:');
        console.error(e.message);
        console.error(e.stack);
    }
}
main().catch(console.error);
