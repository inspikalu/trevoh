const { Connection, PublicKey } = require("@solana/web3.js");

async function checkPnl() {
  const connection = new Connection("https://api.devnet.solana.com", "confirmed");
  const walletPubkey = new PublicKey("766F3Kg8GsJkkjK1rCtx5hWQAMc2BJGTW4xZefWYfv7L");

  console.log("Fetching signatures for", walletPubkey.toBase58());
  const signatures = await connection.getSignaturesForAddress(walletPubkey, { limit: 5 });

  for (const sigInfo of signatures) {
    const tx = await connection.getTransaction(sigInfo.signature, { maxSupportedTransactionVersion: 0 });
    if (!tx || !tx.meta) continue;

    const preBal = tx.meta.preBalances[0];
    const postBal = tx.meta.postBalances[0];
    const solChange = (postBal - preBal) / 1e9;
    
    // Check SPL balances
    const preSpl = tx.meta.preTokenBalances || [];
    const postSpl = tx.meta.postTokenBalances || [];
    
    let splChangeInfo = "No SPL changes";
    if (postSpl.length > 0 || preSpl.length > 0) {
       splChangeInfo = "SPL Token Change present";
    }

    console.log(`\nTX: ${sigInfo.signature}`);
    console.log(`Time: ${new Date(sigInfo.blockTime * 1000).toLocaleString()}`);
    console.log(`SOL Change: ${solChange > 0 ? '+' : ''}${solChange.toFixed(6)} SOL`);
    console.log(`Fee: ${(tx.meta.fee / 1e9).toFixed(6)} SOL`);
    
    if (preSpl.length > 0) {
       const initialSpl = preSpl[0].uiTokenAmount.uiAmount || 0;
       const finalSpl = postSpl[0] ? (postSpl[0].uiTokenAmount.uiAmount || 0) : 0;
       console.log(`Token Balance Change: ${initialSpl} -> ${finalSpl}`);
    } else if (postSpl.length > 0) {
       console.log(`Token Balance Change: 0 -> ${postSpl[0].uiTokenAmount.uiAmount}`);
    }
  }
}

checkPnl().catch(console.error);
