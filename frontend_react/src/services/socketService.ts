import { io, Socket } from 'socket.io-client';
import { AppState, NativeEventSubscription } from 'react-native';
import { GroceryItem, GroceryList, MealPlan } from '@/types/models';
import { logger } from '@/utils/logger';

export interface SocketEventPayloads {
    item_added: GroceryItem;
    item_updated: GroceryItem;
    item_deleted: { id: string; name: string; listId: string };
    list_created: GroceryList;
}

export interface MealPlanJobStatusEvent {
    jobId: string;
    groupId: string;
    status: 'queued' | 'running' | 'completed' | 'failed';
    stage?: string;
    elapsedMs?: number;
}

export interface MealPlanJobCompletedEvent {
    jobId: string;
    groupId: string;
    plan: MealPlan | null;
    elapsedMs?: number;
}

export interface MealPlanJobFailedEvent {
    jobId: string;
    groupId: string;
    error?: string;
}

export type MealPlanSocketEvent =
    | { type: 'status'; data: MealPlanJobStatusEvent }
    | { type: 'completed'; data: MealPlanJobCompletedEvent }
    | { type: 'failed'; data: MealPlanJobFailedEvent }
    | { type: 'connected'; data: undefined };

export type MealPlanSocketListener = (event: MealPlanSocketEvent) => void;

export type ValidEvents = keyof SocketEventPayloads;

export type SocketEventListener<E extends ValidEvents = ValidEvents> = (
    event: E,
    data: SocketEventPayloads[E]
) => void;

export class SocketService {
    private socket: Socket | null = null;
    private eventListeners: Set<SocketEventListener<any>> = new Set();
    private mealPlanListeners: Set<MealPlanSocketListener> = new Set();
    private appStateSubscription: NativeEventSubscription | null = null;
    private cachedUserEmail: string | null = null;
    private readonly log = logger.scope('SocketService');

    connect(userEmail: string) {
        this.cachedUserEmail = userEmail;

        if (this.socket) {
            this.disconnect();
        }

        if (AppState.currentState !== 'active') {
            this.log.warn('connect:skipped-background', { appState: AppState.currentState });
            this.setupAppStateTracking();
            return;
        }

        this.socket = io(__DEV__ ? 'http://localhost:3000' : 'https://apigrocery.gaby15103.org', {
            transports: ['websocket'],
            autoConnect: false,
            auth: { email: userEmail },
            extraHeaders: { 'x-user-email': userEmail },
        });

        this.socket.connect();

        this.socket.onAny((event: string, data: any) => {
            const validEvents: ValidEvents[] = ['item_added', 'item_updated', 'item_deleted', 'list_created'];

            if (validEvents.includes(event as ValidEvents)) {
                this.log.debug('event:valid', { event, data });
                this.eventListeners.forEach((listener) => {
                    listener(event as ValidEvents, data);
                });
            } else {
                this.log.debug('event:system', { event });
            }
        });

        this.socket.on('mealPlan:status', (data: MealPlanJobStatusEvent) => {
            this.log.debug('mealPlan:status', data);
            this.emitMealPlan({ type: 'status', data });
        });

        this.socket.on('mealPlan:completed', (data: MealPlanJobCompletedEvent) => {
            this.log.debug('mealPlan:completed', { jobId: data?.jobId, groupId: data?.groupId });
            this.emitMealPlan({ type: 'completed', data });
        });

        this.socket.on('mealPlan:failed', (data: MealPlanJobFailedEvent) => {
            this.log.warn('mealPlan:failed', data);
            this.emitMealPlan({ type: 'failed', data });
        });

        this.socket.on('connect', () => {
            this.log.info('connected');
            this.emitMealPlan({ type: 'connected', data: undefined });
        });

        this.socket.on('disconnect', (reason) => this.log.warn('disconnected', { reason }));

        this.setupAppStateTracking();
    }

    private emitMealPlan(event: MealPlanSocketEvent) {
        this.mealPlanListeners.forEach((listener) => listener(event));
    }

    private setupAppStateTracking() {
        if (this.appStateSubscription) return;

        this.appStateSubscription = AppState.addEventListener('change', (nextAppState) => {
            if (nextAppState === 'active' && !this.socket?.connected && this.cachedUserEmail) {
                this.log.info('appState:foreground-reconnect');
                this.connect(this.cachedUserEmail);
            } else if (nextAppState !== 'active' && this.socket?.connected) {
                this.log.info('appState:background-disconnect');
                this.socket.disconnect();
            }
        });
    }

    subscribe(callback: SocketEventListener<any>) {
        this.eventListeners.add(callback);
        return () => {
            this.eventListeners.delete(callback);
        };
    }

    subscribeMealPlan(callback: MealPlanSocketListener) {
        this.mealPlanListeners.add(callback);
        return () => {
            this.mealPlanListeners.delete(callback);
        };
    }

    joinGroup(groupId: string) {
        if (this.socket?.connected) {
            this.log.debug('room:join', { groupId });
            this.socket.emit('join_group', groupId);
        }
    }

    disconnect() {
        if (this.socket) {
            this.socket.removeAllListeners();
            this.socket.disconnect();
            this.socket = null;
        }

        if (this.appStateSubscription) {
            this.appStateSubscription.remove();
            this.appStateSubscription = null;
        }

        this.log.info('reset:complete');
    }
}

export const socketService = new SocketService();
