"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentFactory = void 0;
const crypto_1 = __importDefault(require("crypto"));
class AgentFactory {
    static create(name, strategy) {
        return {
            id: crypto_1.default.randomUUID(),
            name,
            strategy,
            status: 'STOPPED',
            createdAt: new Date(),
        };
    }
}
exports.AgentFactory = AgentFactory;
