import fs from 'fs/promises';
import path from 'path';

export interface Store {
  save(key: string, value: any): Promise<void>;
  load(key: string): Promise<any>;
  delete(key: string): Promise<void>;
}

export class LocalStore implements Store {
  private filePath: string;

  constructor(filePath: string = './.trevoh-store.json') {
    this.filePath = path.resolve(filePath);
  }

  async save(key: string, value: any): Promise<void> {
    const data = await this.readAll();
    data[key] = value;
    await fs.writeFile(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  async load(key: string): Promise<any> {
    const data = await this.readAll();
    return data[key];
  }

  async delete(key: string): Promise<void> {
    const data = await this.readAll();
    delete data[key];
    await fs.writeFile(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  private async readAll(): Promise<Record<string, any>> {
    try {
      const content = await fs.readFile(this.filePath, 'utf-8');
      return JSON.parse(content);
    } catch (e: any) {
      if (e.code === 'ENOENT') {
        return {};
      }
      throw e;
    }
  }
}
