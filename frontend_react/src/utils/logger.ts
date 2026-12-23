export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3,
};

interface LogEntry {
    ts: string;
    level: LogLevel;
    scope: string;
    msg: string;
    meta?: unknown;
}

class AppLogger {
    private minLevel: LogLevel = __DEV__ ? 'debug' : 'warn';
    private buffer: LogEntry[] = [];
    private readonly maxBuffer = 250;
    private lastDedupeMap = new Map<string, number>();

    setLevel(level: LogLevel) {
        this.minLevel = level;
    }

    private shouldEmit(level: LogLevel): boolean {
        return LEVEL_WEIGHT[level] >= LEVEL_WEIGHT[this.minLevel];
    }

    private record(level: LogLevel, scope: string, msg: string, meta?: unknown) {
        if (!this.shouldEmit(level)) return;

        const entry: LogEntry = {
            ts: new Date().toISOString().slice(11, 23),
            level,
            scope,
            msg,
            meta,
        };

        this.buffer.push(entry);
        if (this.buffer.length > this.maxBuffer) {
            this.buffer.shift();
        }

        const prefix = `[${entry.ts}][${level.toUpperCase()}][${scope}] ${msg}`;
        if (level === 'error') {
            console.error(prefix, meta ?? '');
        } else if (level === 'warn') {
            console.warn(prefix, meta ?? '');
        } else {
            console.log(prefix, meta ?? '');
        }
    }

    scope(name: string) {
        return {
            debug: (msg: string, meta?: unknown) => this.record('debug', name, msg, meta),
            info: (msg: string, meta?: unknown) => this.record('info', name, msg, meta),
            warn: (msg: string, meta?: unknown) => this.record('warn', name, msg, meta),
            error: (msg: string, meta?: unknown) => this.record('error', name, msg, meta),
            dedupe: (
                key: string,
                windowMs: number,
                msg: string,
                meta?: unknown,
                level: LogLevel = 'debug'
            ) => {
                const now = Date.now();
                const prev = this.lastDedupeMap.get(key) ?? 0;
                if (now - prev < windowMs) return;
                this.lastDedupeMap.set(key, now);
                this.record(level, name, msg, meta);
            },
        };
    }

    dump(): LogEntry[] {
        return [...this.buffer];
    }

    clear() {
        this.buffer = [];
    }
}

export const logger = new AppLogger();