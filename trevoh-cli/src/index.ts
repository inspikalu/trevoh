import chalk from 'chalk';
import bs58 from 'bs58';
import { Command } from 'commander';
const { Select, Input, Password } = require('enquirer');
import { 
  WalletManager, 
  AgentOrchestrator, 
  AgentFactory, 
  EventEmitter, 
  LocalStore, 
  TransactionLog,
  JupiterClient,
  RaydiumClient,
  KaminoClient,
  PythClient,
  BalanceMonitorStrategy,
  BasicDCAStrategy,
  AdvancedConservativeStrategy,
  AdvancedAggressiveStrategy
} from 'trevoh-sdk';
import { Connection, PublicKey } from '@solana/web3.js';
import { spawn } from 'child_process';
import { openSync, readdirSync, unlinkSync } from 'fs';
import path from 'path';

const program = new Command();
const RPC_URL = 'https://api.devnet.solana.com';
const connection = new Connection(RPC_URL);
const events = new EventEmitter();
const store = new LocalStore();
const transactionLog = new TransactionLog(store);
const walletManager = new WalletManager(RPC_URL, store);
const agentOrchestrator = new AgentOrchestrator(events, store);

const jupiterClient = new JupiterClient(connection);
const raydiumClient = new RaydiumClient(connection);
const kaminoClient = new KaminoClient(connection);
const pythClient = new PythClient('https://hermes.pyth.network');

const BANNER = `
${chalk.cyan.bold('████████╗██████╗ ███████╗██╗   ██╗ ██████╗ ██╗  ██╗')}
${chalk.cyan.bold('╚══██╔══╝██╔══██╗██╔════╝██║   ██║██╔═══██╗██║  ██║')}
${chalk.cyan.bold('   ██║   ██████╔╝█████╗  ██║   ██║██║   ██║███████║')}
${chalk.cyan.bold('   ██║   ██╔══██╗██╔══╝  ╚██╗ ██╔╝██║   ██║██╔══██║')}
${chalk.cyan.bold('   ██║   ██║  ██║███████╗ ╚████╔╝ ╚██████╔╝██║  ██║')}
${chalk.cyan.bold('   ╚═╝   ╚═╝  ╚═╝╚══════╝  ╚═══╝   ╚═════╝ ╚═╝  ╚═╝')}
          ${chalk.bgCyan.black(' AGENTIC WALLET PROTOCOL ')}
`;

function logSuccess(msg: string) { console.log(chalk.green(`✔ ${msg}`)); }
function logInfo(msg: string) { console.log(chalk.cyan(`ℹ ${msg}`)); }
function logWarning(msg: string) { console.log(chalk.yellow(`⚠ ${msg}`)); }
function logError(msg: string) { console.error(chalk.red.bold(`✘ ${msg}`)); }

program
  .name('trevoh')
  .description('Trevoh Agentic Wallet CLI')
  .version('1.0.0')
  .hook('preAction', async () => {
    console.log(BANNER);
    await walletManager.loadWallets();
    await agentOrchestrator.loadAgents();
  });

// Wallet Commands
const walletCmd = program.command('wallet').description('Manage wallets');

walletCmd.command('create')
  .description('Create a new wallet')
  .option('-p, --password <password>', 'Password to encrypt the wallet')
  .action(async (options) => {
    try {
      let password = options.password;

      // Enforce minimum password length from CLI flag
      if (password && password.length < 8) {
        return logError('Password must be at least 8 characters long.');
      }

      while (!password || password.length < 8) {
        const prompt = new Password({
          name: 'password',
          message: 'Enter a password to encrypt your new wallet (min. 8 characters):'
        });
        password = await prompt.run();
        if (password.length < 8) {
          logWarning('Password too short. Please use at least 8 characters.');
        }
      }

      const wallet = await walletManager.create(password);
      logSuccess('Wallet created successfully:');
      console.log(`${chalk.dim('Public Key:')} ${chalk.bold.yellow(wallet.id)}`);
      logWarning('Keep your password safe. It is required to start agents with this wallet.');
    } catch (e: any) {
      logError(`Error creating wallet: ${e.message}`);
    }
  });

walletCmd.command('list')
  .description('List all wallets')
  .action(() => {
    const wallets = walletManager.list();
    if (wallets.length === 0) {
      logWarning('No wallets found. Create one with `trevoh wallet create`.');
      return;
    }
    console.log(chalk.bold(`Found ${wallets.length} wallets:\n`));
    wallets.forEach((w: any) => {
      console.log(`  ${chalk.cyan('•')} ${chalk.yellow(w.id)}`);
    });
    console.log('');
  });

walletCmd.command('export')
  .description('Export a wallet private key')
  .argument('[walletId]', 'Wallet public key')
  .action(async (walletId) => {
    try {
      let selectedWallet = walletId;
      const wallets = walletManager.list();
      if (wallets.length === 0) return logError('No wallets found.');

      if (!selectedWallet) {
        const prompt = new Select({
          name: 'walletId',
          message: 'Select a wallet to export:',
          choices: wallets.map(w => w.id)
        });
        selectedWallet = await prompt.run();
      }

      const prompt = new Password({
        name: 'password',
        message: `Enter password for wallet ${selectedWallet.substring(0, 8)}:`
      });
      const password = await prompt.run();

      const keypair = await walletManager.getDecryptedKeypair(selectedWallet, password);
      const secretHex = Buffer.from(keypair.secretKey).toString('hex');
      
      logSuccess('Wallet exported successfully!');
      console.log(`\n${chalk.bold('Public Key:')} ${chalk.yellow(selectedWallet)}`);
      console.log(`${chalk.bold('Private Key (Hex):')} ${chalk.bgRed.white(' ' + secretHex + ' ')}`);
      logWarning('\n⚠️  NEVER SHARE THIS KEY. Anyone with it can take your funds.');
    } catch (e: any) {
      logError(`Error exporting wallet: ${e.message}`);
    }
  });

walletCmd.command('import')
  .description('Import an existing Solana wallet using its private key')
  .argument('[privateKey]', 'Private key (Hex or Base58)')
  .action(async (privateKey) => {
    try {
      let key = privateKey;
      if (!key) {
        const prompt = new Password({
          name: 'privateKey',
          message: 'Enter your private key (Hex or Base58):'
        });
        key = await prompt.run();
      }

      const prompt = new Password({
        name: 'password',
        message: 'Set a password to encrypt this wallet:'
      });
      const password = await prompt.run();
      if (password.length < 8) return logError('Password must be at least 8 characters.');

      let secretKey: Uint8Array;
      if (key.length >= 87) {
        // Assume Base58
        secretKey = bs58.decode(key);
      } else {
        // Assume Hex
        secretKey = Uint8Array.from(Buffer.from(key, 'hex'));
      }

      const wallet = await walletManager.import(secretKey, password);
      logSuccess(`Wallet imported successfully! ID: ${chalk.yellow(wallet.id)}`);
    } catch (e: any) {
      logError(`Error importing wallet: ${e.message}`);
    }
  });

walletCmd.command('balances')
  .description('Show SOL and SPL token balances for a wallet')
  .argument('[walletId]', 'Wallet public key (interactive if omitted)')
  .action(async (walletId) => {
    try {
      let selectedWallet = walletId;
      if (!selectedWallet) {
        const wallets = walletManager.list();
        if (wallets.length === 0) return logError('No wallets found.');
        
        const prompt = new Select({
          name: 'walletId',
          message: 'Select a wallet to check balances:',
          choices: wallets.map(w => w.id)
        });
        selectedWallet = await prompt.run();
      }

      logInfo(`Fetching balances for ${selectedWallet.substring(0, 8)}...`);
      const solBalance = await walletManager.getBalance(selectedWallet);
      
      console.log(`\n${chalk.bold.cyan('WALLET REPORT')}`);
      console.log(chalk.dim('─'.repeat(40)));
      console.log(`  ${chalk.white('SOL Balance:')}  ${chalk.bold.green(solBalance.toFixed(6))} ${chalk.dim('SOL')}`);

      const tokens = await walletManager.getTokenBalances(selectedWallet);
      if (tokens.length > 0) {
        console.log(`\n  ${chalk.bold('SPL Tokens')} (${chalk.cyan(tokens.length)}):`);
        tokens.forEach(t => {
          console.log(`    ${chalk.green(t.uiAmount.padStart(10))} | ${chalk.dim('Mint:')} ${t.mint.substring(0, 8)}...`);
        });
      } else {
        console.log(`\n  ${chalk.dim('No SPL tokens found.')}`);
      }
      console.log('');
    } catch (e: any) {
      logError(`Error fetching balances: ${e.message}`);
    }
  });

walletCmd.command('pnl')
  .description('Calculate Profit and Loss (PnL) for a wallet over its last 5 transactions')
  .argument('[walletId]', 'Wallet public key')
  .action(async (walletId) => {
    try {
      let selectedWallet = walletId;
      if (!selectedWallet) {
        const wallets = walletManager.list();
        if (wallets.length === 0) return logError('No wallets found.');
        
        const prompt = new Select({
          name: 'walletId',
          message: 'Select a wallet to check PnL:',
          choices: wallets.map(w => w.id)
        });
        selectedWallet = await prompt.run();
      }

      logInfo(`Fetching PnL for ${selectedWallet.substring(0, 8)}...`);
      const walletPubkey = new PublicKey(selectedWallet);
      const signatures = await connection.getSignaturesForAddress(walletPubkey, { limit: 5 });

      console.log(`\n${chalk.bold.cyan('WALLET PnL REPORT (Last 5 Txs)')}`);
      console.log(chalk.dim('─'.repeat(50)));

      let totalSolChange = 0;

      for (const sigInfo of signatures) {
        const tx = await connection.getTransaction(sigInfo.signature, { maxSupportedTransactionVersion: 0 });
        if (!tx || !tx.meta) continue;

        const preBal = tx.meta.preBalances[0];
        const postBal = tx.meta.postBalances[0];
        const solChange = (postBal - preBal) / 1e9;
        
        // Ignore tiny fee-only transactions in total PnL if desired, but we'll include all net changes for accuracy.
        totalSolChange += solChange;

        const preSpl = tx.meta.preTokenBalances || [];
        const postSpl = tx.meta.postTokenBalances || [];

        console.log(`\n  ${chalk.bold('TX:')} ${chalk.yellow(sigInfo.signature)}`);
        console.log(`  ${chalk.dim('Date:')} ${new Date(sigInfo.blockTime! * 1000).toLocaleString()}`);
        console.log(`  ${chalk.white('SOL Change:')} ${solChange > 0 ? chalk.green('+' + solChange.toFixed(6)) : chalk.red(solChange.toFixed(6))} ${chalk.dim('SOL')}`);
        console.log(`  ${chalk.dim('Fee:')} ${(tx.meta.fee / 1e9).toFixed(6)} SOL`);

        if (preSpl.length > 0) {
           const initialSpl = preSpl[0].uiTokenAmount.uiAmount || 0;
           const finalSpl = postSpl[0] ? (postSpl[0].uiTokenAmount.uiAmount || 0) : 0;
           console.log(`  ${chalk.white('Token Change:')} ${chalk.bold(initialSpl)} -> ${chalk.bold(finalSpl)}`);
        } else if (postSpl.length > 0) {
           console.log(`  ${chalk.white('Token Change:')} 0 -> ${chalk.bold(postSpl[0].uiTokenAmount.uiAmount)}`);
        }
      }

      console.log(chalk.dim('\n' + '─'.repeat(50)));
      console.log(`  ${chalk.bold('Net SOL:')}  ${totalSolChange > 0 ? chalk.bold.green('+' + totalSolChange.toFixed(6)) : chalk.bold.red(totalSolChange.toFixed(6))} ${chalk.dim('SOL')}\n`);

    } catch (e: any) {
      logError(`Error fetching PnL: ${e.message}`);
    }
  });

// Agent Commands
const agentCmd = program.command('agent').description('Manage agents');

agentCmd.command('create')
  .description('Create a new agent')
  .option('-n, --name <name>', 'Agent name')
  .option('-s, --strategy <strategy>', 'Strategy (CONSERVATIVE|AGGRESSIVE)')
  .action(async (options) => {
    try {
      let name = options.name;
      let strategy = options.strategy;

      if (!name) {
        const prompt = new Input({
          name: 'name',
          message: 'Enter agent name:',
          initial: 'TrevohBot'
        });
        name = await prompt.run();
      }

      if (!strategy) {
        const prompt = new Select({
          name: 'strategy',
          message: 'Choose a strategy:',
          choices: ['AGGRESSIVE', 'CONSERVATIVE']
        });
        strategy = await prompt.run();
      }

      const agent = AgentFactory.create(name!, strategy as any);
      await agentOrchestrator.register(agent);
      
      logSuccess(`${chalk.bold(name)} created successfully!`);
      console.log(`${chalk.dim('ID:')} ${chalk.yellow(agent.id)}`);
      console.log(`${chalk.dim('Strategy:')} ${chalk.cyan(agent.strategy)}`);
    } catch (e: any) {
      logError(`Error creating agent: ${e.message}`);
    }
  });

agentCmd.command('assign-wallet')
  .description('Assign a wallet to an agent')
  .argument('[agentId]', 'Agent ID')
  .argument('[walletId]', 'Wallet ID')
  .action(async (agentId, walletId) => {
    let selectedAgent = agentId;
    let selectedWallet = walletId;

    if (!selectedAgent) {
      const agents = agentOrchestrator.list();
      if (agents.length === 0) return logError('No agents found.');
      const prompt = new Select({
        name: 'id',
        message: 'Select an agent:',
        choices: agents.map(a => ({ name: a.id, message: `${a.name} (${a.id.substring(0, 8)})` }))
      });
      selectedAgent = await prompt.run();
    }

    if (!selectedWallet) {
      const wallets = walletManager.list();
      if (wallets.length === 0) return logError('No wallets found.');
      const prompt = new Select({
        name: 'id',
        message: 'Select a wallet to assign:',
        choices: wallets.map(w => w.id)
      });
      selectedWallet = await prompt.run();
    }

    const success = await agentOrchestrator.assignWallet(selectedAgent!, selectedWallet!);
    if (success) {
      logSuccess(`Wallet linked to agent successfully.`);
    } else {
      logError(`Failed to link wallet. Check IDs.`);
    }
  });

agentCmd.command('list')
  .description('List all agents')
  .action(() => {
    const agents = agentOrchestrator.list();
    if (agents.length === 0) {
      logWarning('No agents found. Create one with `trevoh agent create`.');
      return;
    }
    console.log(chalk.bold(`Found ${agents.length} agents:\n`));
    agents.forEach((a: any) => {
      const statusColor = a.status === 'RUNNING' ? chalk.green : chalk.dim;
      console.log(`  ${chalk.cyan('■')} ${chalk.bold(a.name)} [${statusColor(a.status)}]`);
      console.log(`    ${chalk.dim('ID:')}       ${chalk.yellow(a.id)}`);
      console.log(`    ${chalk.dim('Strategy:')} ${chalk.magenta(a.strategy)}`);
      console.log(`    ${chalk.dim('Wallet:')}   ${a.walletId ? chalk.yellow(a.walletId) : chalk.red('None')}`);
      console.log('');
    });
  });

agentCmd.command('start')
  .description('Start an agent autonomous loop')
  .argument('[id]', 'Agent ID')
  .option('-p, --password <password>', 'Wallet password')
  .option('-d, --daemon', 'Run agent in background (daemon mode)', false)
  .option('-i, --interval <ms>', 'Tick interval in milliseconds', '5000')
  .option('--demo', 'Run in high-frequency demo mode', false)
  .action(async (id, options) => {
    let agentId = id;
    let password = options.password;

    if (!agentId) {
      const agents = agentOrchestrator.list().filter(a => a.walletId);
      if (agents.length === 0) return logError('No agents with assigned wallets found.');
      const prompt = new Select({
        name: 'id',
        message: 'Select an agent to start:',
        choices: agents.map(a => ({ name: a.id, message: `${a.name} (${a.id.substring(0, 8)})` }))
      });
      agentId = await prompt.run();
    }

    const agent = agentOrchestrator.get(agentId!);
    if (!agent) return logError('Agent not found.');

    // Guard: reject stale or unsupported strategy names
    const validStrategies = ['AGGRESSIVE', 'CONSERVATIVE'];
    if (!validStrategies.includes(agent.strategy)) {
      return logError(`Strategy "${agent.strategy}" is no longer supported. Please create a new agent with a valid strategy (AGGRESSIVE or CONSERVATIVE).`);
    }

    if (!password) {
      const prompt = new Password({
        name: 'password',
        message: `Enter password for wallet ${agent.walletId?.substring(0, 8)}:`
      });
      password = await prompt.run();
    }

    if (options.daemon) {
       logInfo(`Spinning up background process for ${chalk.bold(agent.name)}...`);
       const logPath = path.join(process.cwd(), `agent-${agentId}.log`);
       const out = openSync(logPath, 'a');
       const err = openSync(logPath, 'a');

       const args = [process.argv[1], 'agent', 'start', agentId, '-p', password, '-i', options.interval];
       if (options.demo) args.push('--demo');

       const child = spawn(process.argv[0], args, {
         detached: true,
         stdio: ['ignore', out, err]
       });

       child.unref();
       logSuccess(`Agent is now running as a daemon.`);
       console.log(`  ${chalk.dim('Logs:')} ${chalk.cyan(logPath)}`);
       process.exit(0);
    }

    const intervalMs = parseInt(options.interval);
    if (isNaN(intervalMs)) return logError('Invalid interval. Please provide a number.');

    // --- Load or Prompt for Groq API Key (encrypted at rest) ---
    let aiApiKey = process.env.GROQ_API_KEY;
    if (!aiApiKey) {
      const encryptedApiKey = await store.load('groqApiKey');
      if (encryptedApiKey) {
        try {
          const { EncryptionService } = require('trevoh-sdk');
          aiApiKey = await EncryptionService.decrypt(encryptedApiKey, password);
        } catch {
          logWarning('Could not decrypt stored API key. You may need to re-enter it.');
        }
      }
    }
    if (!aiApiKey && ['AGGRESSIVE', 'CONSERVATIVE'].includes(agent.strategy)) {
      const prompt = new Input({
        name: 'apiKey',
        message: 'Enter your Groq API Key (required for AI strategies):'
      });
      aiApiKey = await prompt.run();
      const { EncryptionService } = require('trevoh-sdk');
      const encryptedApiKey = await EncryptionService.encrypt(aiApiKey, password);
      await store.save('groqApiKey', encryptedApiKey);
      logSuccess('API Key encrypted and saved securely.');
    }
    // ----------------------------------------

    // Map strategy type to implementation
    let strategy;
    if (agent.strategy === 'CONSERVATIVE') {
      strategy = new AdvancedConservativeStrategy();
    } else if (agent.strategy === 'AGGRESSIVE') {
      strategy = new AdvancedAggressiveStrategy();
    } else {
      strategy = new BalanceMonitorStrategy();
    }

    const success = await agentOrchestrator.startAgent(
      agentId!,
      strategy,
      walletManager,
      raydiumClient,
      jupiterClient,
      kaminoClient,
      pythClient,
      transactionLog,
      password!,
      intervalMs,
      aiApiKey
    );

    if (success) {
      console.log(`\n${chalk.bgGreen.black(' ACTIVE ')} Agent ${chalk.bold(agent.name)} is running with ${chalk.cyan(strategy.name)} strategy.`);
      console.log(chalk.dim('Press Ctrl+C to safely stop the agent loop.\n'));
      
      process.on('SIGINT', async () => {
        logWarning(`Stopping agent ${agent.name}...`);
        await agentOrchestrator.stopAgent(agentId!);
        process.exit();
      });

      await new Promise(() => {}); 
    } else {
      logError(`Failed to start agent. Verify password and wallet linkage.`);
    }
  });

agentCmd.command('stop')
  .description('Stop an agent autonomous loop')
  .argument('[id]', 'Agent ID')
  .action(async (id) => {
    let agentId = id;
    if (!agentId) {
      const agents = agentOrchestrator.list().filter(a => a.status === 'RUNNING');
      if (agents.length === 0) return logWarning('No running agents found.');
      const prompt = new Select({
        name: 'id',
        message: 'Select an agent to stop:',
        choices: agents.map(a => ({ name: a.id, message: `${a.name} (${a.id.substring(0, 8)})` }))
      });
      agentId = await prompt.run();
    }

    const success = await agentOrchestrator.stopAgent(agentId!);
    if (success) {
      logSuccess(`Agent stopped.`);
    } else {
      logError(`Agent not found or already stopped.`);
    }
  });

// Monitoring Commands
const monitorCmd = program.command('monitor').description('Monitor agents and system');

monitorCmd.command('watch')
  .description('Watch real-time agent events')
  .action(async () => {
    logInfo('Initializing real-time event monitor... (Ctrl+C to exit)');
    
    events.on('agent:created', (agent) => {
      console.log(`${chalk.dim(`[${new Date().toLocaleTimeString()}]`)} ${chalk.cyan('🆕 Agent Created:')} ${chalk.bold(agent.name)}`);
    });
    
    events.on('agent:running', (data) => {
      console.log(`${chalk.dim(`[${new Date().toLocaleTimeString()}]`)} ${chalk.green('▶ Agent Started:')} ${chalk.bold(data.name)}`);
    });
    
    events.on('agent:stopped', (data) => {
      console.log(`${chalk.dim(`[${new Date().toLocaleTimeString()}]`)} ${chalk.red('⏹ Agent Stopped:')} ${chalk.bold(data.name)}`);
    });

    // Poll for new transactions
    let lastProcessedTxCount = 0;
    try {
      const initialTxs = await transactionLog.list();
      lastProcessedTxCount = initialTxs.length;
    } catch (e) {}

    setInterval(async () => {
      try {
        await store.load('transactions');
        const currentTxs = await transactionLog.list();
        
        if (currentTxs.length > lastProcessedTxCount) {
          const newTxs = currentTxs.slice(lastProcessedTxCount);
          for (const tx of newTxs) {
            console.log(`\n${chalk.bgYellow.black(' 💰 TRANSACTION ')} ${chalk.bold(tx.type)}`);
            console.log(`  ${chalk.dim('Agent:')}     ${(tx.agentId || 'Unknown').substring(0, 8)}...`);
            console.log(`  ${chalk.dim('Status:')}    ${chalk.green(tx.status)}`);
            console.log(`  ${chalk.dim('Signature:')} ${chalk.yellow(tx.signature.substring(0, 16))}...`);
          }
          lastProcessedTxCount = currentTxs.length;
        }
      } catch (e) {}
    }, 2000);
  });

monitorCmd.command('clear-logs')
  .description('Clear all agent log files')
  .action(() => {
    try {
      const files = readdirSync(process.cwd());
      const logFiles = files.filter(f => f.startsWith('agent-') && f.endsWith('.log'));
      
      if (logFiles.length === 0) {
        logWarning('No log files found to clear.');
        return;
      }

      logFiles.forEach(f => {
        unlinkSync(path.join(process.cwd(), f));
        console.log(`${chalk.dim('Deleted:')} ${f}`);
      });
      logSuccess(`Successfully cleared ${logFiles.length} log files.`);
    } catch (e: any) {
      logError(`Error clearing logs: ${e.message}`);
    }
  });

// Transaction Commands
const txCmd = program.command('tx').description('View transactions');

txCmd.command('list')
  .description('List all transactions')
  .option('-a, --agent <agentId>', 'Filter by agent ID')
  .action(async (options) => {
    let txs = options.agent ? await transactionLog.getByAgent(options.agent) : await transactionLog.list();

    if (txs.length === 0) return logWarning('No transactions found.');

    console.log(chalk.bold(`Found ${txs.length} transactions:\n`));
    txs.forEach(tx => {
      const date = chalk.dim(`[${new Date(tx.timestamp).toLocaleString()}]`);
      console.log(`${date} ${chalk.cyan(tx.type)} | ${chalk.bold.green(tx.status)} | ${chalk.yellow(tx.signature.substring(0, 20))}...`);
    });
  });

// Protocol Commands
const protocolCmd = program.command('protocol').description('Execute protocol operations');

// Jupiter
const jupiterCmd = protocolCmd.command('jupiter').description('Jupiter protocol operations');
jupiterCmd.command('quote')
  .description('Get a swap quote')
  .requiredOption('--from <mint>', 'Input token mint')
  .requiredOption('--to <mint>', 'Output token mint')
  .requiredOption('--amount <amount>', 'Amount in atoms')
  .action(async (options) => {
    try {
      logInfo('Fetching Jupiter quote...');
      const quote = await jupiterClient.getQuote(options.from, options.to, options.amount);
      logSuccess('Quote received:');
      console.log(JSON.stringify(quote, null, 2));
    } catch (e: any) {
      logError(`Error fetching quote: ${e.message}`);
    }
  });

// Raydium
const raydiumCmd = protocolCmd.command('raydium').description('Raydium protocol operations');
raydiumCmd.command('pools')
  .description('List available pools')
  .action(async () => {
    logInfo('Fetching Raydium pools...');
    const pools = await raydiumClient.getPools();
    console.log(chalk.bold(`Found ${pools.length} pools.\n`));
    pools.forEach((p: any) => {
      console.log(`  ${chalk.cyan('•')} ${chalk.bold(p.type)} | ${p.id.substring(0, 8)}... | TVL: $${p.tvl.toFixed(2)}`);
    });
  });

// Kamino
const kaminoCmd = protocolCmd.command('kamino').description('Kamino protocol operations');
kaminoCmd.command('pools')
  .description('List available lending pools')
  .action(async () => {
    logInfo('Fetching Kamino lending pools...');
    const pools = await kaminoClient.getPools();
    console.log(chalk.bold(`Found ${pools.length} pools.\n`));
    pools.forEach((p: any) => {
      console.log(`  ${chalk.cyan('•')} ${chalk.bold(p.symbol || 'Unknown')} | ${chalk.dim('Mint:')} ${p.mint.substring(0, 8)}...`);
    });
  });

program.parse(process.argv);
