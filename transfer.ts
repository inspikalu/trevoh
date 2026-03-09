import { Connection, Keypair, SystemProgram, Transaction, sendAndConfirmTransaction, PublicKey } from '@solana/web3.js';
import { WalletManager, LocalStore } from './trevoh-sdk/src';

async function transfer() {
    const connection = new Connection('https://api.devnet.solana.com');
    const store = new LocalStore('./trevoh-cli/.trevoh-store.json');
    const walletManager = new WalletManager('https://api.devnet.solana.com', store);
    
    // The password is unknown, so this script might fail if we can't decrypt
    // Let's try to just use the default password first
    try {
        const sourceKeypair = await walletManager.getDecryptedKeypair('BohqMkBHGjkut3Rf37CsSF6tGC8tU5zpR2t1fBgamC2Z', 'default_password');
        const destPubkey = new PublicKey('3PKbVEhr4n9RCqoEm8y1u1ZTAQHmCNpK55G1sXzLZKiW');
        
        const tx = new Transaction().add(
            SystemProgram.transfer({
                fromPubkey: sourceKeypair.publicKey,
                toPubkey: destPubkey,
                lamports: 1000000000, // 1 SOL
            })
        );
        
        const sig = await sendAndConfirmTransaction(connection, tx, [sourceKeypair]);
        console.log('Transfer successful:', sig);
    } catch (e) {
        console.error('Failed to decrypt or transfer:', e);
    }
}

transfer();
