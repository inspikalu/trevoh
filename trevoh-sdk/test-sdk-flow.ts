import { Connection, PublicKey } from '@solana/web3.js';
import { 
  WalletManager, 
  AgentOrchestrator, 
  AgentFactory, 
  EventEmitter, 
  LocalStore, 
  RaydiumClient,
  KaminoClient,
  JupiterClient
} from './src';

async function runTest() {
  console.log('--- Starting Trevoh SDK Integration Test ---');
  
  const connection = new Connection('https://api.devnet.solana.com');
  const events = new EventEmitter();
  
  // 1. Initialize Store and Wallet Manager
  // Point to the CLI store to use existing wallet
  const store = new LocalStore('../trevoh-cli/.trevoh-store.json');
  const walletManager = new WalletManager('https://api.devnet.solana.com', store);
  
  await walletManager.loadWallets();
  const wallets = walletManager.list();
  console.log(`Loaded ${wallets.length} wallets from store.`);
  
  if (wallets.length === 0) {
    console.log('No wallets found. Creating a test wallet...');
    const newWallet = await walletManager.create('test_password');
    console.log(`Created wallet: ${newWallet.id}`);
  }
  
  const activeWallet = walletManager.list()[0];
  console.log(`Using wallet: ${activeWallet.id}`);

  // 2. Test Agent Creation and Orchestration
  const orchestrator = new AgentOrchestrator(events);
  const agent = AgentFactory.create('SDK-Test-Agent', 'CONSERVATIVE');
  orchestrator.register(agent);
  console.log(`Agent registered: ${agent.name} [${agent.id}]`);
  
  orchestrator.assignWallet(agent.id, activeWallet.id);
  console.log(`Assigned wallet ${activeWallet.id} to agent ${agent.id}`);
  
  orchestrator.updateStatus(agent.id, 'RUNNING');
  console.log(`Agent status updated to: ${agent.status}`);

  // 3. Test Protocol Clients (Read-only for now)
  console.log('\n--- Checking Protocols ---');
  
  const raydium = new RaydiumClient(connection);
  const pools = await raydium.getPools();
  console.log(`Raydium Pools: ${pools.length} (Expected 0 due to hardcoding)`);
  
  const kamino = new KaminoClient(connection);
  const kPools = await kamino.getPools();
  console.log(`Kamino Pools: ${kPools.length} (Expected 0 due to hardcoding)`);
  
  const jupiter = new JupiterClient(connection);
  try {
    // Try a simple SOL/USDC quote on Jupiter (Mainnet API)
    const quote = await jupiter.getQuote(
      'So11111111111111111111111111111111111111112', // SOL
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
      '100000000' // 0.1 SOL
    );
    console.log('Jupiter Quote Success!');
  } catch (e) {
    console.log(`Jupiter Quote Failed (as expected on Devnet/Limited env): ${e.message}`);
  }

  // 4. Test Transaction Logging
  console.log('\n--- Checking Transaction Logging ---');
  const { TransactionLog } = require('./src');
  const txLog = new TransactionLog(store);
  
  const testTx = {
    id: 'test-tx-id',
    agentId: agent.id,
    walletId: activeWallet.id,
    type: 'SWAP',
    status: 'SUCCESS',
    signature: '5testSignatureHBNJMKLPoiuytrewqASDFGHJKLmnbvcxz',
    timestamp: new Date()
  };
  
  await txLog.add(testTx);
  const logs = await txLog.list();
  console.log(`Transactions logged: ${logs.length}`);
  const found = await txLog.getBySignature(testTx.signature);
  console.log(`Found transaction by signature: ${found ? 'Yes' : 'No'}`);

  console.log('\n--- SDK Test Complete ---');
}

runTest().catch(console.error);
