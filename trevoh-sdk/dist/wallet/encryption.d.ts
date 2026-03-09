export declare class EncryptionService {
    /**
     * Encrypts a private key using a password and PBKDF2
     */
    static encrypt(data: string, password: string): Promise<string>;
    /**
     * Decrypts the private key
     */
    static decrypt(encryptedPayload: string, password: string): Promise<string>;
}
