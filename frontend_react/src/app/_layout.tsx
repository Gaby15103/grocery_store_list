import React, {ReactNode, useEffect, useRef} from 'react';
import '../global.css';
import {AppState, AppStateStatus, StatusBar} from 'react-native';
import {Slot, useRouter, useSegments} from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import {AuthProvider, useAuth} from "@/context/authContext";
import {GroupProvider, useGroups} from "@/context/groupContext";
import {socketService} from "@/services/socketService";
import {ListProvider} from "@/context/listContext";
import {ThemeProvider} from "@/context/themeContext";
import {PortalHost} from '@rn-primitives/portal';
import {ItemProvider} from "@/context/itemContext";
import {SocketProvider} from "@/context/socketContext";
import {MealPlanProvider} from "@/context/mealPlanContext";
import {logger} from "@/utils/logger";

function AppLifecycleObserver() {
    const {loadGroups} = useGroups();
    const { syncTokenWithServer, isLoggedIn, isHydrated, userProfile } = useAuth();
    const appState = useRef(AppState.currentState);
    const router = useRouter();
    const segments = useSegments();
    const didRedirectRef = useRef<string | null>(null);
    const log = logger.scope('AppLifeCycleObserver');


    useEffect(() => {
        log.debug('eval', { isHydrated, isLoggedIn, segments: segments.join('/') });
        if (!isHydrated) return;

        const inAuthGroup = segments[0] === 'setup';

        if (!isLoggedIn && !inAuthGroup) {
            if (didRedirectRef.current !== '/setup') {
                didRedirectRef.current = '/setup';
                log.warn('Redirecting to /setup because isLoggedIn=false', {
                    segments: segments.join('/'),
                });
                router.replace('/setup');
            }
        } else if (isLoggedIn && inAuthGroup) {
            if (didRedirectRef.current !== '/drawer/home') {
                didRedirectRef.current = '/drawer/home';
                log.info('Redirecting to /drawer/home because already logged in');
                router.replace('/drawer/home');
            }
        } else {
            didRedirectRef.current = null;
        }
    }, [isLoggedIn, isHydrated, segments, router]);

    const wasConnectedRef = useRef<boolean | null>(null);
    const lastGroupSyncRef = useRef<number>(0);
    const groupSyncInFlightRef = useRef<Promise<void> | null>(null);

    const triggerGroupSync = async (reason: 'netinfo-reconnect' | 'appstate-active' | 'auth-init') => {
        const now = Date.now();
        if (groupSyncInFlightRef.current) return groupSyncInFlightRef.current;
        if (now - lastGroupSyncRef.current < 1500) {
            log.debug('groupSync:skipped-cooldown', { reason });
            return;
        }

        lastGroupSyncRef.current = now;
        log.debug('groupSync:start', { reason });

        const promise = Promise.resolve(loadGroups())
            .catch((err) => log.error('groupSync:failed', { reason, err }))
            .finally(() => {
                groupSyncInFlightRef.current = null;
            });

        groupSyncInFlightRef.current = promise;
        return promise;
    };

    useEffect(() => {
        if (!isLoggedIn) return;

        syncTokenWithServer();

        const unsubscribeNet = NetInfo.addEventListener((state) => {
            const isOnline = Boolean(state.isConnected && state.type !== 'none' && state.isInternetReachable !== false);
            const wasOnline = wasConnectedRef.current;
            wasConnectedRef.current = isOnline;

            log.debug('netinfo:state', {
                isOnline,
                wasOnline,
                type: state.type,
                isInternetReachable: state.isInternetReachable,
            });

            if (isOnline && wasOnline === false) {
                log.info('netinfo:restored');
                void triggerGroupSync('netinfo-reconnect');
            }
        });

        const handleAppStateChange = (nextAppState: AppStateStatus) => {
            const prevState = appState.current;
            appState.current = nextAppState;

            if (prevState.match(/inactive|background/) && nextAppState === 'active') {
                log.info('appstate:resumed', { from: prevState });
                void triggerGroupSync('appstate-active');
            }
        };

        const subscription = AppState.addEventListener('change', handleAppStateChange);

        return () => {
            unsubscribeNet();
            subscription.remove();
        };
    }, [isLoggedIn]);

    return <Slot/>;
}

export default function RootLayout() {
    return (
        <AuthProvider>
            <AuthenticatedAppContent />
        </AuthProvider>
    );
}
function AuthenticatedAppContent() {
    const { userProfile, isLoggedIn } = useAuth();

    const activeEmail = React.useMemo(
        () => (isLoggedIn ? userProfile?.email?.trim() || null : null),
        [isLoggedIn, userProfile?.email]
    );

    return (
        <SocketProvider userEmail={activeEmail || null}>
            <GroupProvider>
                <ListProvider>
                    <ThemeProvider>
                        <ItemProvider>
                            <MealPlanProvider>
                                <AppLifecycleObserver />
                                <PortalHost />
                            </MealPlanProvider>
                        </ItemProvider>
                    </ThemeProvider>
                </ListProvider>
            </GroupProvider>
        </SocketProvider>
    );
}