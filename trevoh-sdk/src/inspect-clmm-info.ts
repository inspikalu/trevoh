import { Connection } from '@solana/web3.js';
import { Raydium } from '@raydium-io/raydium-sdk-v2';

async function main() {
  const connection = new Connection('https://api.devnet.solana.com');
  const raydium = await Raydium.load({
    connection,
    cluster: 'devnet',
    disableLoadToken: true,
  });

  const poolId = 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM';
  const clmmInfo = await (raydium as any).clmm.getPoolInfoFromRpc(poolId);
  console.log('CLMM Info keys:', Object.keys(clmmInfo));
  if (clmmInfo.poolKeys) {
      console.log('PoolKeys sample:', Object.keys(clmmInfo.poolKeys).slice(0, 5));
  }
}

main().catch(console.error);
