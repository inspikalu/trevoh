export interface Store {
    save(key: string, value: any): Promise<void>;
    load(key: string): Promise<any>;
    delete(key: string): Promise<void>;
}
export declare class LocalStore implements Store {
    private filePath;
    constructor(filePath?: string);
    save(key: string, value: any): Promise<void>;
    load(key: string): Promise<any>;
    delete(key: string): Promise<void>;
    private readAll;
}
