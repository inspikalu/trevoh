import { Connection, Keypair, PublicKey } from '@solana/web3.js';
import { Raydium, TxVersion } from '@raydium-io/raydium-sdk-v2';
import BN from 'bn.js';

async function main() {
  const connection = new Connection('https://api.devnet.solana.com');
  const owner = Keypair.generate(); // Dummy owner
  const raydium = await Raydium.load({
    connection,
    owner,
    cluster: 'devnet',
    disableLoadToken: true,
  });

  const poolId = 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM';
  const clmmInfo = await (raydium as any).clmm.getPoolInfoFromRpc(poolId);
  
  console.log('Attempting CLMM swap...');
  try {
    const { execute } = await (raydium as any).clmm.swap({
      poolInfo: clmmInfo.poolInfo,
      poolKeys: clmmInfo.poolKeys,
      inputMint: new PublicKey('So11111111111111111111111111111111111111112'),
      amountIn: new BN(1000000),
      amountOutMin: new BN(0),
      observationId: clmmInfo.poolInfo.observationId,
      ownerInfo: { useSOLBalance: true },
      remainingAccounts: [],
      txVersion: TxVersion.V0,
    });
    console.log('Swap call success');
  } catch (e: any) {
    console.error('Swap call failed:');
    console.error(e.message);
    console.error(e.stack);
  }
}

main().catch(console.error);
