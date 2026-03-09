"use strict";
/**
 * Configuration interfaces for Trevoh Strategies.
 * This allows for better Separation of Concerns and dynamic tuning.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_STRATEGY_CONFIG = void 0;
exports.DEFAULT_STRATEGY_CONFIG = {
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
