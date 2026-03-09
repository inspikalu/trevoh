import { Keypair, Transaction, VersionedTransaction } from '@solana/web3.js';

export class SignerService {
  static signTransaction(
    transaction: Transaction | VersionedTransaction, 
    keypair: Keypair
  ): Transaction | VersionedTransaction {
    if ('version' in transaction) {
      transaction.sign([keypair]);
      return transaction;
    } else {
      transaction.sign(keypair);
      return transaction;
    }
  }
}
