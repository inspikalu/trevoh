import { Connection, PublicKey, Keypair } from '@solana/web3.js';
import { Raydium } from '@raydium-io/raydium-sdk-v2';
import BN from 'bn.js';

async function inspectClmmTickData() {
  const connection = new Connection('https://api.devnet.solana.com');
  const poolId = 'FXAXqgjNK6JVzVV2frumKTEuxC8hTEUhVTJTRhMMwLmM';
  
  console.log('Loading Raydium...');
  const raydium = await Raydium.load({
    connection,
    cluster: 'devnet',
    disableLoadToken: true,
  });

  console.log('Fetching CLMM info...');
  const clmmInfo = await (raydium as any).clmm.getPoolInfoFromRpc(poolId);
  
  console.log('--- clmmInfo Structure ---');
  console.log('Keys:', Object.keys(clmmInfo));
  console.log('tickData keys:', Object.keys(clmmInfo.tickData));
  
  const poolTickData = clmmInfo.tickData[poolId];
  console.log(`tickData[${poolId}] keys:`, poolTickData ? Object.keys(poolTickData) : 'UNDEFINED');
  
  if (poolTickData) {
     const startIndex = Object.keys(poolTickData)[0];
     console.log(`Sample tickData[${poolId}][${startIndex}]:`, poolTickData[startIndex]);
  }
}

inspectClmmTickData().catch(console.error);
