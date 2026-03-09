type EventCallback = (data: any) => void;
export declare class EventEmitter {
    private listeners;
    on(event: string, callback: EventCallback): void;
    off(event: string, callback: EventCallback): void;
    emit(event: string, data?: any): void;
}
export {};
