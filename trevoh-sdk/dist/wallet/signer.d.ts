import { Keypair, Transaction, VersionedTransaction } from '@solana/web3.js';
export declare class SignerService {
    static signTransaction(transaction: Transaction | VersionedTransaction, keypair: Keypair): Transaction | VersionedTransaction;
}
