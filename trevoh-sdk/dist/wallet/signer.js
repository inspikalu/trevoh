"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SignerService = void 0;
class SignerService {
    static signTransaction(transaction, keypair) {
        if ('version' in transaction) {
            transaction.sign([keypair]);
            return transaction;
        }
        else {
            transaction.sign(keypair);
            return transaction;
        }
    }
}
exports.SignerService = SignerService;
