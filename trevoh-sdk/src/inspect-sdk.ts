import { Connection } from '@solana/web3.js';
import { Raydium } from '@raydium-io/raydium-sdk-v2';

async function main() {
  const connection = new Connection('https://api.devnet.solana.com');
  const raydium = await Raydium.load({
    connection,
    cluster: 'devnet',
    disableLoadToken: true,
  });

  console.log('Liquidity methods:', Object.keys(raydium.liquidity || {}));
  if (raydium.liquidity) {
      // @ts-ignore
      console.log('Liquidity.swap params:', raydium.liquidity.swap.toString().split(')')[0] + ')');
  }
}

main().catch(console.error);
