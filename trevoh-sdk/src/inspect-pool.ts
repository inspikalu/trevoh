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
  console.log(`Fetching pool info for ${poolId}...`);
  
  try {
     const poolData = await raydium.api.fetchPoolById({ ids: poolId });
     console.log('Pool details:', JSON.stringify(poolData[0], null, 2));
  } catch (e: any) {
      console.error('Fetch failed:', e.message);
  }
}

main().catch(console.error);
