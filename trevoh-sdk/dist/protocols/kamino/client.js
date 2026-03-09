"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.KaminoClient = void 0;
const web3_js_1 = require("@solana/web3.js");
const kit_1 = require("@solana/kit");
const klend_sdk_1 = require("@kamino-finance/klend-sdk");
// Kamino mainnet market (read-only pool listing — no Devnet deployment)
const KAMINO_MAIN_MARKET = '7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF';
const KAMINO_DEVNET_MARKET = '7uSST2KmT9LNowBbpqyQQY58sHe8BexCdf7rYngn45fi';
/**
 * Helper to convert modern Solana Kit instructions to legacy web3.js instructions
 */
function toLegacyIx(ix) {
    return new web3_js_1.TransactionInstruction({
        programId: new web3_js_1.PublicKey(ix.programAddress),
        keys: ix.accounts.map((acc) => ({
            pubkey: new web3_js_1.PublicKey(acc.address),
            isSigner: acc.role === 1 || acc.role === 3, // SIGNER or SIGNER_WRITABLE (AccountRole enum)
            isWritable: acc.role === 2 || acc.role === 3, // WRITABLE or SIGNER_WRITABLE
        })),
        data: Buffer.from(ix.data),
    });
}
class KaminoClient {
    constructor(connection) {
        this.cachedMarket = null;
        this.connection = connection;
    }
    async getMarket() {
        if (this.cachedMarket)
            return this.cachedMarket;
        try {
            const rpc = (0, kit_1.createSolanaRpc)(this.connection.rpcEndpoint);
            const market = await klend_sdk_1.KaminoMarket.load(rpc, KAMINO_DEVNET_MARKET, 400);
            if (market) {
                this.cachedMarket = market;
                return market;
            }
        }
        catch (e) {
            throw e || new Error('Failed to load Kamino market from Devnet RPC');
        }
        throw new Error('Failed to load Kamino market from Devnet RPC');
    }
    async getPools() {
        try {
            const market = await this.getMarket();
            await market.loadReserves();
            return Array.from(market.reserves.values()).map(reserve => ({
                address: reserve.address.toString(),
                symbol: reserve.getTokenSymbol(),
                mint: reserve.getLiquidityMint().toString(),
            }));
        }
        catch (e) {
            console.warn('Kamino Market failed, returning empty list:', e.message);
            return [];
        }
    }
    async supply(keypair, mint, amount) {
        const market = await this.getMarket();
        const action = await klend_sdk_1.KaminoAction.buildDepositTxns(market, amount, mint, { address: keypair.publicKey.toBase58() }, new klend_sdk_1.VanillaObligation(market.programId), true, // useV2Ixs
        undefined);
        const ixs = klend_sdk_1.KaminoAction.actionToIxs(action).map(toLegacyIx);
        const transaction = new web3_js_1.Transaction().add(...ixs);
        const signature = await (0, web3_js_1.sendAndConfirmTransaction)(this.connection, transaction, [keypair]);
        return { signature };
    }
    async withdraw(keypair, mint, amount) {
        const market = await this.getMarket();
        const action = await klend_sdk_1.KaminoAction.buildWithdrawTxns(market, amount, mint, { address: keypair.publicKey.toBase58() }, new klend_sdk_1.VanillaObligation(market.programId), true, undefined);
        const ixs = klend_sdk_1.KaminoAction.actionToIxs(action).map(toLegacyIx);
        const transaction = new web3_js_1.Transaction().add(...ixs);
        const signature = await (0, web3_js_1.sendAndConfirmTransaction)(this.connection, transaction, [keypair]);
        return { signature };
    }
    async borrow(keypair, mint, amount) {
        const market = await this.getMarket();
        const action = await klend_sdk_1.KaminoAction.buildBorrowTxns(market, amount, mint, { address: keypair.publicKey.toBase58() }, new klend_sdk_1.VanillaObligation(market.programId), true, // useV2Ixs
        undefined, // scopeRefreshConfig
        0, // extraComputeBudget
        true, // includeAtaIxs
        false, // requestElevationGroup
        undefined // initUserMetadata
        );
        const ixs = klend_sdk_1.KaminoAction.actionToIxs(action).map(toLegacyIx);
        const transaction = new web3_js_1.Transaction().add(...ixs);
        const signature = await (0, web3_js_1.sendAndConfirmTransaction)(this.connection, transaction, [keypair]);
        return { signature };
    }
    async repay(keypair, mint, amount) {
        const market = await this.getMarket();
        const action = await klend_sdk_1.KaminoAction.buildRepayTxns(market, amount, mint, { address: keypair.publicKey.toBase58() }, new klend_sdk_1.VanillaObligation(market.programId), true, // useV2Ixs
        undefined, // scopeRefreshConfig
        0n // currentSlot
        );
        const ixs = klend_sdk_1.KaminoAction.actionToIxs(action).map(toLegacyIx);
        const transaction = new web3_js_1.Transaction().add(...ixs);
        const signature = await (0, web3_js_1.sendAndConfirmTransaction)(this.connection, transaction, [keypair]);
        return { signature };
    }
}
exports.KaminoClient = KaminoClient;
