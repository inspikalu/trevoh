import { GlobalConfig } from 'trevoh-sdk';

/**
 * Trevoh Bot Configuration
 * 
 * This is the CENTRAL PLACE to tune your bot's behavior for the demo video.
 * Changes here only affect the Telegram Bot and do not require rebuilding the SDK.
 */
export const BotConfig: GlobalConfig = {
  aggressive: {
    // How sensitive is the bot to price moves? (Lower = more active)
    // 0.0001 = 0.0001% change will trigger a trade (Ultra-sensitive for demo)
    momentumBuyThreshold: 0.0001,
    momentumSellThreshold: -0.0001,
    
    // When should the bot stop trading to protect capital? (0.2 = 20% loss)
    drawdownHaltThreshold: 0.2,
    
    // What % of your SOL balance should be used per trade? (0.1 = 10%)
    positionSizePercent: 0.1,
  },
  
  conservative: {
    // Safety thresholds for the conservative strategy
    stopLossThreshold: 0.1,
    drawdownHaltThreshold: 0.2,
    
    // Minimum SOL required in wallet to start DCA (Lowered for demo)
    dcaMinBalanceSol: 0.05,
    
    // What % of your balance to buy each DCA tick? (0.05 = 5%)
    dcaPositionSizePercent: 0.05,
  }
};
