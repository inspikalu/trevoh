/**
 * Configuration interfaces for Trevoh Strategies.
 * This allows for better Separation of Concerns and dynamic tuning.
 */

export interface AggressiveConfig {
  momentumBuyThreshold: number;
  momentumSellThreshold: number;
  drawdownHaltThreshold: number;
  positionSizePercent: number;
}

export interface ConservativeConfig {
  stopLossThreshold: number;
  drawdownHaltThreshold: number;
  dcaMinBalanceSol: number;
  dcaPositionSizePercent: number;
}

export interface GlobalConfig {
  aggressive: AggressiveConfig;
  conservative: ConservativeConfig;
}

export const DEFAULT_STRATEGY_CONFIG: GlobalConfig = {
  aggressive: {
    momentumBuyThreshold: 0.001,
    momentumSellThreshold: -0.05,
    drawdownHaltThreshold: 0.05,
    positionSizePercent: 0.1,
  },
  conservative: {
    stopLossThreshold: 0.02,
    drawdownHaltThreshold: 0.05,
    dcaMinBalanceSol: 1.1,
    dcaPositionSizePercent: 0.02,
  }
};
