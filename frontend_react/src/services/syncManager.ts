import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '@/utils/logger';

export interface SyncTask {
    id: string;
    method: 'POST' | 'PUT' | 'DELETE' | 'PATCH';
    path: string;
    body: Record<string, any> | null;
}

class SyncManager {
    private readonly STORAGE_KEY = 'sync_queue';
    private isProcessing = false;
    private readonly log = logger.scope('SyncManager');

    /**
     * Enqueues a mutations task to AsyncStorage for offline fallback
     */
    async enqueue(method: SyncTask['method'], path: string, body: any): Promise<void> {
        try {
            const queue = await this.getQueue();

            const newTask: SyncTask = {
                id: Math.random().toString(36).substring(2, 9) + Date.now().toString(),
                method,
                path,
                body: body || null,
            };

            queue.push(newTask);
            await AsyncStorage.setItem(this.STORAGE_KEY, JSON.stringify(queue));
            this.log.info('enqueue:queued', { method, path, queueLength: queue.length });
        } catch (error) {
            this.log.error('enqueue:failed', { method, path, error });
        }
    }

    /**
     * Processes the backlog queue sequentially when connection returns
     */
    async processQueue(apiInstance: any): Promise<void> {
        if (this.isProcessing) return;

        const queue = await this.getQueue();
        if (queue.length === 0) return;

        this.isProcessing = true;
        this.log.info('queue:processing', { count: queue.length });

        const remainingTasks = [...queue];

        for (const task of queue) {
            try {
                await apiInstance.request({
                    method: task.method,
                    path: task.path,
                    body: task.body,
                });

                remainingTasks.shift();
                await AsyncStorage.setItem(this.STORAGE_KEY, JSON.stringify(remainingTasks));
                this.log.info('queue:replay-ok', { id: task.id, path: task.path });
            } catch (error) {
                this.log.error('queue:replay-failed', { id: task.id, path: task.path, error });
                break;
            }
        }

        this.isProcessing = false;
    }

    /**
     * Helper to retrieve and parse the current queue array safely
     */
    async getQueue(): Promise<SyncTask[]> {
        try {
            const storedQueue = await AsyncStorage.getItem(this.STORAGE_KEY);
            return storedQueue ? (JSON.parse(storedQueue) as SyncTask[]) : [];
        } catch (_) {
            return [];
        }
    }
}

export const syncManager = new SyncManager();