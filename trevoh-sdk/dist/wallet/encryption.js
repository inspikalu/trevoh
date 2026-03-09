"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EncryptionService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const ALGORITHM = 'aes-256-gcm';
class EncryptionService {
    /**
     * Encrypts a private key using a password and PBKDF2
     */
    static async encrypt(data, password) {
        const salt = crypto_1.default.randomBytes(16);
        const key = crypto_1.default.pbkdf2Sync(password, salt, 100000, 32, 'sha512');
        const iv = crypto_1.default.randomBytes(12);
        const cipher = crypto_1.default.createCipheriv(ALGORITHM, key, iv);
        let encrypted = cipher.update(data, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        const authTag = cipher.getAuthTag();
        return JSON.stringify({
            salt: salt.toString('hex'),
            iv: iv.toString('hex'),
            data: encrypted,
            authTag: authTag.toString('hex')
        });
    }
    /**
     * Decrypts the private key
     */
    static async decrypt(encryptedPayload, password) {
        const { salt, iv, data, authTag } = JSON.parse(encryptedPayload);
        const key = crypto_1.default.pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100000, 32, 'sha512');
        const decipher = crypto_1.default.createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'hex'));
        decipher.setAuthTag(Buffer.from(authTag, 'hex'));
        let decrypted = decipher.update(data, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    }
}
exports.EncryptionService = EncryptionService;
