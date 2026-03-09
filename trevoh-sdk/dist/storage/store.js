"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LocalStore = void 0;
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
class LocalStore {
    constructor(filePath = './.trevoh-store.json') {
        this.filePath = path_1.default.resolve(filePath);
    }
    async save(key, value) {
        const data = await this.readAll();
        data[key] = value;
        await promises_1.default.writeFile(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
    }
    async load(key) {
        const data = await this.readAll();
        return data[key];
    }
    async delete(key) {
        const data = await this.readAll();
        delete data[key];
        await promises_1.default.writeFile(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
    }
    async readAll() {
        try {
            const content = await promises_1.default.readFile(this.filePath, 'utf-8');
            return JSON.parse(content);
        }
        catch (e) {
            if (e.code === 'ENOENT') {
                return {};
            }
            throw e;
        }
    }
}
exports.LocalStore = LocalStore;
