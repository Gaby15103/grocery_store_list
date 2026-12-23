import React, { createContext, useContext, useEffect, ReactNode } from 'react';
import { socketService, SocketEventListener, SocketEventPayloads, ValidEvents } from "@/services/socketService";
import { logger } from '@/utils/logger';

interface SocketContextType {
    joinGroup: (groupId: string) => void;
    subscribeToEvents: (callback: SocketEventListener) => () => void;
}

const SocketContext = createContext<SocketContextType | null>(null);

interface SocketProviderProps {
    children: ReactNode;
    userEmail: string | null;
}

export const SocketProvider = ({ children, userEmail }: SocketProviderProps) => {
    const log = logger.scope('SocketCtx');
    useEffect(() => {
        if (userEmail) {
            log.info('connect', { userEmail });
            socketService.connect(userEmail);
        }
        return () => {
            log.info('disconnect');
            socketService.disconnect();
        };
    }, [userEmail]);

    const joinGroup = (groupId: string) => {
        socketService.joinGroup(groupId);
    };

    const subscribeToEvents = (callback: SocketEventListener) => {
        return socketService.subscribe(callback);
    };

    return (
        <SocketContext.Provider value={{ joinGroup, subscribeToEvents }}>
            {children}
        </SocketContext.Provider>
    );
};

export const useSocket = () => {
    const context = useContext(SocketContext);
    if (!context) {
        throw new Error('useSocket must be used within a SocketProvider');
    }
    return context;
};

export function useSocketEvent<E extends ValidEvents>(
    targetEvent: E,
    callback: (data: SocketEventPayloads[E]) => void
) {
    const hookLog = logger.scope('SocketEvent');
    const { subscribeToEvents } = useSocket();

    const savedCallback = React.useRef(callback);

    useEffect(() => {
        savedCallback.current = callback;
    }, [callback]);

    useEffect(() => {
        const handleIncomingPayload = (event: ValidEvents, data: any) => {
            if (event === targetEvent) {
                hookLog.debug('matched', { event, data });
                savedCallback.current(data as SocketEventPayloads[E]);
            }
        };

        const unsubscribe = subscribeToEvents(handleIncomingPayload);
        return () => {
            hookLog.debug('unsubscribe', { targetEvent });
            unsubscribe();
        };
    }, [targetEvent, subscribeToEvents]); // Removed callback from dependencies safely
}
