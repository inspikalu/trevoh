import { Connection, PublicKey } from '@solana/web3.js';
import { RaydiumClient, KaminoClient } from './src';

async function debug() {
  const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
  
  console.log('--- Debugging Raydium ---');
  const raydium = new RaydiumClient(connection, true);
  try {
    const pools = await raydium.getPools();
    console.log('Raydium Pools Count:', pools?.length);
    if (pools && pools.length > 0) {
      console.log('First Pool:', JSON.stringify(pools[0], null, 2));
    } else {
      console.log('No Raydium pools returned from API.');
    }
  } catch (e) {
    console.error('Raydium Error:', e);
  }

  console.log('\n--- Debugging Kamino ---');
  const kamino = new KaminoClient(connection);
  try {
    const kPools = await kamino.getPools();
    console.log('Kamino Reserves Count:', kPools?.length);
    if (kPools && kPools.length > 0) {
      console.log('First Reserve:', JSON.stringify(kPools[0], null, 2));
    } else {
      console.log('No Kamino reserves found.');
    }
  } catch (e) {
    console.error('Kamino Error:', e);
  }
}

debug();
