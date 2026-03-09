"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const chalk_1 = __importDefault(require("chalk"));
const bs58_1 = __importDefault(require("bs58"));
const commander_1 = require("commander");
const { Select, Input, Password } = require('enquirer');
const trevoh_sdk_1 = require("trevoh-sdk");
const web3_js_1 = require("@solana/web3.js");
const child_process_1 = require("child_process");
const fs_1 = require("fs");
const path_1 = __importDefault(require("path"));
const program = new commander_1.Command();
const RPC_URL = 'https://api.devnet.solana.com';
const connection = new web3_js_1.Connection(RPC_URL);
const events = new trevoh_sdk_1.EventEmitter();
const store = new trevoh_sdk_1.LocalStore();
const transactionLog = new trevoh_sdk_1.TransactionLog(store);
const walletManager = new trevoh_sdk_1.WalletManager(RPC_URL, store);
const agentOrchestrator = new trevoh_sdk_1.AgentOrchestrator(events, store);
const jupiterClient = new trevoh_sdk_1.JupiterClient(connection);
const raydiumClient = new trevoh_sdk_1.RaydiumClient(connection);
const kaminoClient = new trevoh_sdk_1.KaminoClient(connection);
const pythClient = new trevoh_sdk_1.PythClient('https://hermes.pyth.network');
const BANNER = `
${chalk_1.default.cyan.bold('████████╗██████╗ ███████╗██╗   ██╗ ██████╗ ██╗  ██╗')}
${chalk_1.default.cyan.bold('╚══██╔══╝██╔══██╗██╔════╝██║   ██║██╔═══██╗██║  ██║')}
${chalk_1.default.cyan.bold('   ██║   ██████╔╝█████╗  ██║   ██║██║   ██║███████║')}
${chalk_1.default.cyan.bold('   ██║   ██╔══██╗██╔══╝  ╚██╗ ██╔╝██║   ██║██╔══██║')}
${chalk_1.default.cyan.bold('   ██║   ██║  ██║███████╗ ╚████╔╝ ╚██████╔╝██║  ██║')}
${chalk_1.default.cyan.bold('   ╚═╝   ╚═╝  ╚═╝╚══════╝  ╚═══╝   ╚═════╝ ╚═╝  ╚═╝')}
          ${chalk_1.default.bgCyan.black(' AGENTIC WALLET PROTOCOL ')}
`;
function logSuccess(msg) { console.log(chalk_1.default.green(`✔ ${msg}`)); }
function logInfo(msg) { console.log(chalk_1.default.cyan(`ℹ ${msg}`)); }
function logWarning(msg) { console.log(chalk_1.default.yellow(`⚠ ${msg}`)); }
function logError(msg) { console.error(chalk_1.default.red.bold(`✘ ${msg}`)); }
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
        console.log(`${chalk_1.default.dim('Public Key:')} ${chalk_1.default.bold.yellow(wallet.id)}`);
        logWarning('Keep your password safe. It is required to start agents with this wallet.');
    }
    catch (e) {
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
    console.log(chalk_1.default.bold(`Found ${wallets.length} wallets:\n`));
    wallets.forEach((w) => {
        console.log(`  ${chalk_1.default.cyan('•')} ${chalk_1.default.yellow(w.id)}`);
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
        if (wallets.length === 0)
            return logError('No wallets found.');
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
        console.log(`\n${chalk_1.default.bold('Public Key:')} ${chalk_1.default.yellow(selectedWallet)}`);
        console.log(`${chalk_1.default.bold('Private Key (Hex):')} ${chalk_1.default.bgRed.white(' ' + secretHex + ' ')}`);
        logWarning('\n⚠️  NEVER SHARE THIS KEY. Anyone with it can take your funds.');
    }
    catch (e) {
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
        if (password.length < 8)
            return logError('Password must be at least 8 characters.');
        let secretKey;
        if (key.length >= 87) {
            // Assume Base58
            secretKey = bs58_1.default.decode(key);
        }
        else {
            // Assume Hex
            secretKey = Uint8Array.from(Buffer.from(key, 'hex'));
        }
        const wallet = await walletManager.import(secretKey, password);
        logSuccess(`Wallet imported successfully! ID: ${chalk_1.default.yellow(wallet.id)}`);
    }
    catch (e) {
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
            if (wallets.length === 0)
                return logError('No wallets found.');
            const prompt = new Select({
                name: 'walletId',
                message: 'Select a wallet to check balances:',
                choices: wallets.map(w => w.id)
            });
            selectedWallet = await prompt.run();
        }
        logInfo(`Fetching balances for ${selectedWallet.substring(0, 8)}...`);
        const solBalance = await walletManager.getBalance(selectedWallet);
        console.log(`\n${chalk_1.default.bold.cyan('WALLET REPORT')}`);
        console.log(chalk_1.default.dim('─'.repeat(40)));
        console.log(`  ${chalk_1.default.white('SOL Balance:')}  ${chalk_1.default.bold.green(solBalance.toFixed(6))} ${chalk_1.default.dim('SOL')}`);
        const tokens = await walletManager.getTokenBalances(selectedWallet);
        if (tokens.length > 0) {
            console.log(`\n  ${chalk_1.default.bold('SPL Tokens')} (${chalk_1.default.cyan(tokens.length)}):`);
            tokens.forEach(t => {
                console.log(`    ${chalk_1.default.green(t.uiAmount.padStart(10))} | ${chalk_1.default.dim('Mint:')} ${t.mint.substring(0, 8)}...`);
            });
        }
        else {
            console.log(`\n  ${chalk_1.default.dim('No SPL tokens found.')}`);
        }
        console.log('');
    }
    catch (e) {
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
            if (wallets.length === 0)
                return logError('No wallets found.');
            const prompt = new Select({
                name: 'walletId',
                message: 'Select a wallet to check PnL:',
                choices: wallets.map(w => w.id)
            });
            selectedWallet = await prompt.run();
        }
        logInfo(`Fetching PnL for ${selectedWallet.substring(0, 8)}...`);
        const walletPubkey = new web3_js_1.PublicKey(selectedWallet);
        const signatures = await connection.getSignaturesForAddress(walletPubkey, { limit: 5 });
        console.log(`\n${chalk_1.default.bold.cyan('WALLET PnL REPORT (Last 5 Txs)')}`);
        console.log(chalk_1.default.dim('─'.repeat(50)));
        let totalSolChange = 0;
        for (const sigInfo of signatures) {
            const tx = await connection.getTransaction(sigInfo.signature, { maxSupportedTransactionVersion: 0 });
            if (!tx || !tx.meta)
                continue;
            const preBal = tx.meta.preBalances[0];
            const postBal = tx.meta.postBalances[0];
            const solChange = (postBal - preBal) / 1e9;
            // Ignore tiny fee-only transactions in total PnL if desired, but we'll include all net changes for accuracy.
            totalSolChange += solChange;
            const preSpl = tx.meta.preTokenBalances || [];
            const postSpl = tx.meta.postTokenBalances || [];
            console.log(`\n  ${chalk_1.default.bold('TX:')} ${chalk_1.default.yellow(sigInfo.signature)}`);
            console.log(`  ${chalk_1.default.dim('Date:')} ${new Date(sigInfo.blockTime * 1000).toLocaleString()}`);
            console.log(`  ${chalk_1.default.white('SOL Change:')} ${solChange > 0 ? chalk_1.default.green('+' + solChange.toFixed(6)) : chalk_1.default.red(solChange.toFixed(6))} ${chalk_1.default.dim('SOL')}`);
            console.log(`  ${chalk_1.default.dim('Fee:')} ${(tx.meta.fee / 1e9).toFixed(6)} SOL`);
            if (preSpl.length > 0) {
                const initialSpl = preSpl[0].uiTokenAmount.uiAmount || 0;
                const finalSpl = postSpl[0] ? (postSpl[0].uiTokenAmount.uiAmount || 0) : 0;
                console.log(`  ${chalk_1.default.white('Token Change:')} ${chalk_1.default.bold(initialSpl)} -> ${chalk_1.default.bold(finalSpl)}`);
            }
            else if (postSpl.length > 0) {
                console.log(`  ${chalk_1.default.white('Token Change:')} 0 -> ${chalk_1.default.bold(postSpl[0].uiTokenAmount.uiAmount)}`);
            }
        }
        console.log(chalk_1.default.dim('\n' + '─'.repeat(50)));
        console.log(`  ${chalk_1.default.bold('Net SOL:')}  ${totalSolChange > 0 ? chalk_1.default.bold.green('+' + totalSolChange.toFixed(6)) : chalk_1.default.bold.red(totalSolChange.toFixed(6))} ${chalk_1.default.dim('SOL')}\n`);
    }
    catch (e) {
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
        const agent = trevoh_sdk_1.AgentFactory.create(name, strategy);
        await agentOrchestrator.register(agent);
        logSuccess(`${chalk_1.default.bold(name)} created successfully!`);
        console.log(`${chalk_1.default.dim('ID:')} ${chalk_1.default.yellow(agent.id)}`);
        console.log(`${chalk_1.default.dim('Strategy:')} ${chalk_1.default.cyan(agent.strategy)}`);
    }
    catch (e) {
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
        if (agents.length === 0)
            return logError('No agents found.');
        const prompt = new Select({
            name: 'id',
            message: 'Select an agent:',
            choices: agents.map(a => ({ name: a.id, message: `${a.name} (${a.id.substring(0, 8)})` }))
        });
        selectedAgent = await prompt.run();
    }
    if (!selectedWallet) {
        const wallets = walletManager.list();
        if (wallets.length === 0)
            return logError('No wallets found.');
        const prompt = new Select({
            name: 'id',
            message: 'Select a wallet to assign:',
            choices: wallets.map(w => w.id)
        });
        selectedWallet = await prompt.run();
    }
    const success = await agentOrchestrator.assignWallet(selectedAgent, selectedWallet);
    if (success) {
        logSuccess(`Wallet linked to agent successfully.`);
    }
    else {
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
    console.log(chalk_1.default.bold(`Found ${agents.length} agents:\n`));
    agents.forEach((a) => {
        const statusColor = a.status === 'RUNNING' ? chalk_1.default.green : chalk_1.default.dim;
        console.log(`  ${chalk_1.default.cyan('■')} ${chalk_1.default.bold(a.name)} [${statusColor(a.status)}]`);
        console.log(`    ${chalk_1.default.dim('ID:')}       ${chalk_1.default.yellow(a.id)}`);
        console.log(`    ${chalk_1.default.dim('Strategy:')} ${chalk_1.default.magenta(a.strategy)}`);
        console.log(`    ${chalk_1.default.dim('Wallet:')}   ${a.walletId ? chalk_1.default.yellow(a.walletId) : chalk_1.default.red('None')}`);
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
        if (agents.length === 0)
            return logError('No agents with assigned wallets found.');
        const prompt = new Select({
            name: 'id',
            message: 'Select an agent to start:',
            choices: agents.map(a => ({ name: a.id, message: `${a.name} (${a.id.substring(0, 8)})` }))
        });
        agentId = await prompt.run();
    }
    const agent = agentOrchestrator.get(agentId);
    if (!agent)
        return logError('Agent not found.');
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
        logInfo(`Spinning up background process for ${chalk_1.default.bold(agent.name)}...`);
        const logPath = path_1.default.join(process.cwd(), `agent-${agentId}.log`);
        const out = (0, fs_1.openSync)(logPath, 'a');
        const err = (0, fs_1.openSync)(logPath, 'a');
        const args = [process.argv[1], 'agent', 'start', agentId, '-p', password, '-i', options.interval];
        if (options.demo)
            args.push('--demo');
        const child = (0, child_process_1.spawn)(process.argv[0], args, {
            detached: true,
            stdio: ['ignore', out, err]
        });
        child.unref();
        logSuccess(`Agent is now running as a daemon.`);
        console.log(`  ${chalk_1.default.dim('Logs:')} ${chalk_1.default.cyan(logPath)}`);
        process.exit(0);
    }
    const intervalMs = parseInt(options.interval);
    if (isNaN(intervalMs))
        return logError('Invalid interval. Please provide a number.');
    // --- Load or Prompt for Groq API Key (encrypted at rest) ---
    let aiApiKey = process.env.GROQ_API_KEY;
    if (!aiApiKey) {
        const encryptedApiKey = await store.load('groqApiKey');
        if (encryptedApiKey) {
            try {
                const { EncryptionService } = require('trevoh-sdk');
                aiApiKey = await EncryptionService.decrypt(encryptedApiKey, password);
            }
            catch {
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
        strategy = new trevoh_sdk_1.AdvancedConservativeStrategy();
    }
    else if (agent.strategy === 'AGGRESSIVE') {
        strategy = new trevoh_sdk_1.AdvancedAggressiveStrategy();
    }
    else {
        strategy = new trevoh_sdk_1.BalanceMonitorStrategy();
    }
    const success = await agentOrchestrator.startAgent(agentId, strategy, walletManager, raydiumClient, jupiterClient, kaminoClient, pythClient, transactionLog, password, intervalMs, aiApiKey);
    if (success) {
        console.log(`\n${chalk_1.default.bgGreen.black(' ACTIVE ')} Agent ${chalk_1.default.bold(agent.name)} is running with ${chalk_1.default.cyan(strategy.name)} strategy.`);
        console.log(chalk_1.default.dim('Press Ctrl+C to safely stop the agent loop.\n'));
        process.on('SIGINT', async () => {
            logWarning(`Stopping agent ${agent.name}...`);
            await agentOrchestrator.stopAgent(agentId);
            process.exit();
        });
        await new Promise(() => { });
    }
    else {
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
        if (agents.length === 0)
            return logWarning('No running agents found.');
        const prompt = new Select({
            name: 'id',
            message: 'Select an agent to stop:',
            choices: agents.map(a => ({ name: a.id, message: `${a.name} (${a.id.substring(0, 8)})` }))
        });
        agentId = await prompt.run();
    }
    const success = await agentOrchestrator.stopAgent(agentId);
    if (success) {
        logSuccess(`Agent stopped.`);
    }
    else {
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
        console.log(`${chalk_1.default.dim(`[${new Date().toLocaleTimeString()}]`)} ${chalk_1.default.cyan('🆕 Agent Created:')} ${chalk_1.default.bold(agent.name)}`);
    });
    events.on('agent:running', (data) => {
        console.log(`${chalk_1.default.dim(`[${new Date().toLocaleTimeString()}]`)} ${chalk_1.default.green('▶ Agent Started:')} ${chalk_1.default.bold(data.name)}`);
    });
    events.on('agent:stopped', (data) => {
        console.log(`${chalk_1.default.dim(`[${new Date().toLocaleTimeString()}]`)} ${chalk_1.default.red('⏹ Agent Stopped:')} ${chalk_1.default.bold(data.name)}`);
    });
    // Poll for new transactions
    let lastProcessedTxCount = 0;
    try {
        const initialTxs = await transactionLog.list();
        lastProcessedTxCount = initialTxs.length;
    }
    catch (e) { }
    setInterval(async () => {
        try {
            await store.load('transactions');
            const currentTxs = await transactionLog.list();
            if (currentTxs.length > lastProcessedTxCount) {
                const newTxs = currentTxs.slice(lastProcessedTxCount);
                for (const tx of newTxs) {
                    console.log(`\n${chalk_1.default.bgYellow.black(' 💰 TRANSACTION ')} ${chalk_1.default.bold(tx.type)}`);
                    console.log(`  ${chalk_1.default.dim('Agent:')}     ${(tx.agentId || 'Unknown').substring(0, 8)}...`);
                    console.log(`  ${chalk_1.default.dim('Status:')}    ${chalk_1.default.green(tx.status)}`);
                    console.log(`  ${chalk_1.default.dim('Signature:')} ${chalk_1.default.yellow(tx.signature.substring(0, 16))}...`);
                }
                lastProcessedTxCount = currentTxs.length;
            }
        }
        catch (e) { }
    }, 2000);
});
monitorCmd.command('clear-logs')
    .description('Clear all agent log files')
    .action(() => {
    try {
        const files = (0, fs_1.readdirSync)(process.cwd());
        const logFiles = files.filter(f => f.startsWith('agent-') && f.endsWith('.log'));
        if (logFiles.length === 0) {
            logWarning('No log files found to clear.');
            return;
        }
        logFiles.forEach(f => {
            (0, fs_1.unlinkSync)(path_1.default.join(process.cwd(), f));
            console.log(`${chalk_1.default.dim('Deleted:')} ${f}`);
        });
        logSuccess(`Successfully cleared ${logFiles.length} log files.`);
    }
    catch (e) {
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
    if (txs.length === 0)
        return logWarning('No transactions found.');
    console.log(chalk_1.default.bold(`Found ${txs.length} transactions:\n`));
    txs.forEach(tx => {
        const date = chalk_1.default.dim(`[${new Date(tx.timestamp).toLocaleString()}]`);
        console.log(`${date} ${chalk_1.default.cyan(tx.type)} | ${chalk_1.default.bold.green(tx.status)} | ${chalk_1.default.yellow(tx.signature.substring(0, 20))}...`);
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
    }
    catch (e) {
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
    console.log(chalk_1.default.bold(`Found ${pools.length} pools.\n`));
    pools.forEach((p) => {
        console.log(`  ${chalk_1.default.cyan('•')} ${chalk_1.default.bold(p.type)} | ${p.id.substring(0, 8)}... | TVL: $${p.tvl.toFixed(2)}`);
    });
});
// Kamino
const kaminoCmd = protocolCmd.command('kamino').description('Kamino protocol operations');
kaminoCmd.command('pools')
    .description('List available lending pools')
    .action(async () => {
    logInfo('Fetching Kamino lending pools...');
    const pools = await kaminoClient.getPools();
    console.log(chalk_1.default.bold(`Found ${pools.length} pools.\n`));
    pools.forEach((p) => {
        console.log(`  ${chalk_1.default.cyan('•')} ${chalk_1.default.bold(p.symbol || 'Unknown')} | ${chalk_1.default.dim('Mint:')} ${p.mint.substring(0, 8)}...`);
    });
});
program.parse(process.argv);
