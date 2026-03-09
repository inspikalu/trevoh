import { Connection } from '@solana/web3.js';
import { Raydium } from '@raydium-io/raydium-sdk-v2';

async function main() {
  const connection = new Connection('https://api.devnet.solana.com');
  console.log('Fetching Raydium pools on devnet...');
  
  const raydium = await Raydium.load({
    connection,
    cluster: 'devnet',
    disableLoadToken: true,
  });

  const poolList = await raydium.api.getPoolList({
    pageSize: 20,
    page: 1,
  });

  console.log(`Found ${poolList.data.length} pools.`);
  
  for (const pool of poolList.data) {
    console.log(`- Pool ID: ${pool.id}`);
    console.log(`  Type: ${pool.programId}`);
    console.log(`  TVL: ${pool.tvl}`);
    console.log(`  MintA: ${pool.mintA?.address}`);
    console.log(`  MintB: ${pool.mintB?.address}`);
    console.log('---');
  }
}

main().catch(console.error);
