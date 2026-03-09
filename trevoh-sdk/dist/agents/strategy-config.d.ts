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
export declare const DEFAULT_STRATEGY_CONFIG: GlobalConfig;
