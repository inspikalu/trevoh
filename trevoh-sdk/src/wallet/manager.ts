import { Keypair, Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { EncryptionService } from './encryption';
import { LocalStore } from '../storage/store';

export interface WalletInfo {
  id: string;
  publicKey: string;
  encryptedKey: string;
}

export class WalletManager {
  private wallets: Map<string, WalletInfo> = new Map();
  private connection: Connection;
  private store: LocalStore | undefined;

  constructor(rpcUrl: string = 'https://api.devnet.solana.com', store?: LocalStore) {
    this.connection = new Connection(rpcUrl, 'confirmed');
    this.store = store;
  }

  async loadWallets(): Promise<void> {
    if (!this.store) return;
    const storedWallets = await this.store.load('wallets') || {};
    Object.entries(storedWallets).forEach(([id, info]: [string, any]) => {
      this.wallets.set(id, info);
    });
  }

  private async saveWallets(): Promise<void> {
    if (!this.store) return;
    const data: Record<string, WalletInfo> = {};
    this.wallets.forEach((info, id) => {
      data[id] = info;
    });
    await this.store.save('wallets', data);
  }

  async create(password: string): Promise<WalletInfo> {
    const keypair = Keypair.generate();
    const id = keypair.publicKey.toBase58();
    const secretHex = Buffer.from(keypair.secretKey).toString('hex');
    
    const encryptedKey = await EncryptionService.encrypt(secretHex, password);
    const walletInfo = { id, publicKey: id, encryptedKey };
    
    this.wallets.set(id, walletInfo);
    await this.saveWallets();
    return walletInfo;
  }

  async import(secretKeyArray: Uint8Array, password: string): Promise<WalletInfo> {
    const keypair = Keypair.fromSecretKey(secretKeyArray);
    const id = keypair.publicKey.toBase58();
    const secretHex = Buffer.from(keypair.secretKey).toString('hex');
    
    const encryptedKey = await EncryptionService.encrypt(secretHex, password);
    const walletInfo = { id, publicKey: id, encryptedKey };
    
    this.wallets.set(id, walletInfo);
    await this.saveWallets();
    return walletInfo;
  }

  list(): WalletInfo[] {
    return Array.from(this.wallets.values());
  }

  get(walletId: string): WalletInfo | undefined {
    return this.wallets.get(walletId);
  }

  async delete(walletId: string): Promise<boolean> {
    const deleted = this.wallets.delete(walletId);
    if (deleted) {
      await this.saveWallets();
    }
    return deleted;
  }

  async getBalance(walletId: string): Promise<number> {
    const wallet = this.get(walletId);
    if (!wallet) throw new Error('Wallet not found');
    
    const balance = await this.connection.getBalance(new PublicKey(wallet.publicKey));
    return balance / LAMPORTS_PER_SOL;
  }

  async getTokenBalances(walletId: string): Promise<{ mint: string; balance: number; decimals: number; uiAmount: string }[]> {
    const wallet = this.get(walletId);
    if (!wallet) throw new Error('Wallet not found');

    const tokenAccounts = await this.connection.getParsedTokenAccountsByOwner(
      new PublicKey(wallet.publicKey),
      { programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA') }
    );

    return tokenAccounts.value.map((account) => {
      const parsed = account.account.data.parsed.info;
      const decimals = parsed.tokenAmount.decimals;
      const balance = parsed.tokenAmount.uiAmount || 0;
      return {
        mint: parsed.mint,
        balance,
        decimals,
        uiAmount: parsed.tokenAmount.uiAmountString || '0',
      };
    });
  }
  
  async getDecryptedKeypair(walletId: string, password: string): Promise<Keypair> {
    const wallet = this.get(walletId);
    if (!wallet) throw new Error('Wallet not found');
    
    const secretHex = await EncryptionService.decrypt(wallet.encryptedKey, password);
    const secretKeyArray = Uint8Array.from(Buffer.from(secretHex, 'hex'));
    return Keypair.fromSecretKey(secretKeyArray);
  }
}
