import React, { createContext, useContext, useState, useEffect } from 'react';
import { authRepository } from '@/repositories/authRepository';
import { User } from '@/types/models';
// import messaging from '@react-native-firebase/messaging'; // Uncomment if using React Native Firebase Messaging
import { logger } from '@/utils/logger';

interface AuthContextType {
    isLoggedIn: boolean;
    isHydrated: boolean;
    isLoading: boolean;
    userProfile: User | null;
    syncCode: string;
    pendingInvites: any[];
    recentContacts: string[];
    loadProfile: () => Promise<void>;
    register: (fName: string, lName: string, email: string) => Promise<void>;
    provisionNewUser :(fName: string, lName: string, email: string, targetGroupId?: string, message?: string) => Promise<void>;
    updateProfile: (firstName: string, lastName: string, email: string) => Promise<void>;
    linkWithCode: (code: string) => Promise<void>;
    syncTokenWithServer: () => Promise<void>;
    refreshSocialData: () => Promise<void>;
    sendInvitation: (groupId: string, email: string) => Promise<void>;
    fetchInvitations: () => Promise<void>;
    respondToInvitation: (groupId: string, status: string) => Promise<void>;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
    const [isHydrated, setIsHydrated] = useState<boolean>(false);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [userProfile, setUserProfile] = useState<User | null>(null);
    const [syncCode, setSyncCode] = useState<string>('Not Generated');
    const [pendingInvites, setPendingInvites] = useState<any[]>([]);
    const [recentContacts, setRecentContacts] = useState<string[]>([]);
    const log = logger.scope('AuthCtx');

    useEffect(() => {
        let active = true;

        const initializeAuth = async () => {
            try {
                const loggedIn = await authRepository.isLoggedIn();
                const code = await authRepository.getSyncCode();

                if (!active) return;

                setIsLoggedIn(loggedIn);
                setSyncCode(code);

                if (loggedIn) {
                    await loadProfile();
                }
            } catch (e) {
                log.error('initializeAuth:failed', e);
            } finally {
                if (active) {
                    setIsHydrated(true);
                }
            }
        };

        initializeAuth();

        return () => {
            active = false;
        };
    }, []);

    const loadProfile = async () => {
        try {
            const profile = await authRepository.fetchProfile();
            setUserProfile(profile);
        } catch (e) {
            log.error('loadProfile:failed', e);
        }
    };

    const register = async (fName: string, lName: string, email: string) => {
        setIsLoading(true);
        try {
            await authRepository.registerUser(fName, lName, email);
            setIsLoggedIn(true);

            const code = await authRepository.getSyncCode();
            setSyncCode(code);

            await loadProfile();
        } finally {
            setIsLoading(false);
        }
    };

    const provisionNewUser = async (fName: string, lName: string, email: string, targetGroupId?: string, message?: string) => {
        setIsLoading(true);
        try {
            await authRepository.createUserToGroup(fName, lName, email, targetGroupId, message);
        } finally {
            setIsLoading(false);
        }
    };

    const updateProfile = async (firstName: string, lastName: string, email: string) => {
        setIsLoading(true);
        try {
            await authRepository.updateProfile(firstName, lastName, email);
            await loadProfile();
        } finally {
            setIsLoading(false);
        }
    };

    const linkWithCode = async (code: string) => {
        setIsLoading(true);
        try {
            await authRepository.linkAccount(code);
            setIsLoggedIn(true);

            const newCode = await authRepository.getSyncCode();
            setSyncCode(newCode);

            await loadProfile();
        } finally {
            setIsLoading(false);
        }
    };

    const syncTokenWithServer = async () => {
        const email = await authRepository.getEmail();
        if (!email) return;
        try {
            // If using native Firebase Messaging:
            // const token = await messaging().getToken();
            // const token = "mock-device-token-string";
            //
            // if (token) {
            //     await authRepository.saveToken(token);
            //     log.info('fcmToken:synced', { email });
            // }
        } catch (e) {
            log.error('fcmToken:failed', e);
        }
    };

    const refreshSocialData = async () => {
        try {
            const invites = await authRepository.getInvites();
            const contacts = await authRepository.getContacts();
            setPendingInvites(invites);
            setRecentContacts(contacts);
        } catch (e) {
            log.warn('socialSync:failed', e);
        }
    };

    const sendInvitation = async (groupId: string, email: string) => {
        await authRepository.inviteUser(groupId, email);
        await refreshSocialData();
    };

    const fetchInvitations = async () => {
        setIsLoading(true);
        try {
            await refreshSocialData();
        } finally {
            setIsLoading(false);
        }
    };

    const respondToInvitation = async (groupId: string, status: string) => {
        try {
            await authRepository.acceptInvite(groupId, status);

            setPendingInvites(prev => prev.filter(invite => invite.groupId !== groupId));

            await refreshSocialData();
        } catch (e) {
            log.error('respondInvite:failed', { groupId, status, error: e });
            throw e;
        }
    };

    const logout = async () => {
        await authRepository.clearAllLocalData();
        setIsLoggedIn(false);
        setUserProfile(null);
        setPendingInvites([]);
        setRecentContacts([]);
        setSyncCode('Not Generated');
    };

    return (
        <AuthContext.Provider
            value={{
                isLoggedIn,
                isHydrated,
                isLoading,
                userProfile,
                syncCode,
                pendingInvites,
                recentContacts,
                loadProfile,
                register,
                provisionNewUser,
                updateProfile,
                linkWithCode,
                syncTokenWithServer,
                refreshSocialData,
                sendInvitation,
                fetchInvitations,
                respondToInvitation,
                logout,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

// Global shorthand hook to consume context across screen items cleanly
export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used within an AuthProvider');
    return context;
};