import { 
  Connection, 
  PublicKey, 
  Transaction, 
  sendAndConfirmTransaction,
  Keypair,
  TransactionInstruction
} from '@solana/web3.js';
import { createSolanaRpc, type Address } from '@solana/kit';
import { KaminoMarket, KaminoAction, VanillaObligation } from '@kamino-finance/klend-sdk';
import BN from 'bn.js';

// Kamino mainnet market (read-only pool listing — no Devnet deployment)
const KAMINO_MAIN_MARKET = '7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF' as Address;
const KAMINO_DEVNET_MARKET = '7uSST2KmT9LNowBbpqyQQY58sHe8BexCdf7rYngn45fi' as Address;


/**
 * Helper to convert modern Solana Kit instructions to legacy web3.js instructions
 */
function toLegacyIx(ix: any): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programAddress),
    keys: ix.accounts.map((acc: any) => ({
      pubkey: new PublicKey(acc.address),
      isSigner: acc.role === 1 || acc.role === 3, // SIGNER or SIGNER_WRITABLE (AccountRole enum)
      isWritable: acc.role === 2 || acc.role === 3, // WRITABLE or SIGNER_WRITABLE
    })),
    data: Buffer.from(ix.data),
  });
}

export class KaminoClient {
  private connection: Connection;

  constructor(connection: Connection) {
    this.connection = connection;
  }

  private cachedMarket: KaminoMarket | null = null;

  private async getMarket(): Promise<KaminoMarket> {
    if (this.cachedMarket) return this.cachedMarket;

    try {
        const rpc = createSolanaRpc(this.connection.rpcEndpoint);
        const market = await KaminoMarket.load(rpc, KAMINO_DEVNET_MARKET, 400);
        if (market) {
            this.cachedMarket = market;
            return market;
        }
    } catch (e) {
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
    } catch (e: any) {
      console.warn('Kamino Market failed, returning empty list:', e.message);
      return [];
    }
  }

  async supply(keypair: Keypair, mint: PublicKey, amount: string) {
    const market = await this.getMarket();

    const action = await KaminoAction.buildDepositTxns(
      market,
      amount,
      mint as any,
      { address: keypair.publicKey.toBase58() } as any,
      new VanillaObligation(market.programId),
      true, // useV2Ixs
      undefined
    );

    const ixs = KaminoAction.actionToIxs(action).map(toLegacyIx);
    const transaction = new Transaction().add(...ixs);
    
    const signature = await sendAndConfirmTransaction(
      this.connection,
      transaction,
      [keypair]
    );

    return { signature };
  }

  async withdraw(keypair: Keypair, mint: PublicKey, amount: string) {
    const market = await this.getMarket();

    const action = await KaminoAction.buildWithdrawTxns(
      market,
      amount,
      mint as any,
      { address: keypair.publicKey.toBase58() } as any,
      new VanillaObligation(market.programId),
      true,
      undefined
    );

    const ixs = KaminoAction.actionToIxs(action).map(toLegacyIx);
    const transaction = new Transaction().add(...ixs);

    const signature = await sendAndConfirmTransaction(
      this.connection,
      transaction,
      [keypair]
    );

    return { signature };
  }

  async borrow(keypair: Keypair, mint: PublicKey, amount: string) {
    const market = await this.getMarket();

    const action = await KaminoAction.buildBorrowTxns(
      market,
      amount,
      mint as any,
      { address: keypair.publicKey.toBase58() } as any,
      new VanillaObligation(market.programId),
      true, // useV2Ixs
      undefined, // scopeRefreshConfig
      0, // extraComputeBudget
      true, // includeAtaIxs
      false, // requestElevationGroup
      undefined // initUserMetadata
    );

    const ixs = KaminoAction.actionToIxs(action).map(toLegacyIx);
    const transaction = new Transaction().add(...ixs);

    const signature = await sendAndConfirmTransaction(
      this.connection,
      transaction,
      [keypair]
    );

    return { signature };
  }

  async repay(keypair: Keypair, mint: PublicKey, amount: string) {
    const market = await this.getMarket();

    const action = await KaminoAction.buildRepayTxns(
      market,
      amount,
      mint as any,
      { address: keypair.publicKey.toBase58() } as any,
      new VanillaObligation(market.programId),
      true, // useV2Ixs
      undefined, // scopeRefreshConfig
      0n // currentSlot
    );

    const ixs = KaminoAction.actionToIxs(action).map(toLegacyIx);
    const transaction = new Transaction().add(...ixs);

    const signature = await sendAndConfirmTransaction(
      this.connection,
      transaction,
      [keypair]
    );

    return { signature };
  }
}
