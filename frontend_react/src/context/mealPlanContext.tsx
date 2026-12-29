import React, {createContext, useContext, useState, useCallback, useRef, useEffect} from 'react';
import { mealPlanRepository } from '@/repositories/mealPlanRepository';
import { socketService, MealPlanSocketEvent } from '@/services/socketService';
import {
    GroupMealPreferences,
    MealPlan,
    RecipeIngredient,
    UpdatePreferencesPayload, UpdateRecipeMetaPayload,
    MealPlanJobResponse, MealPlanHistoryWeek,
} from '@/types/models';
import { logger } from '@/utils/logger';

const POLL_INTERVAL_MS = 12000;

interface MealPlanContextType {
    currentPlan: MealPlan | null;
    preferences: GroupMealPreferences | null;
    history: MealPlanHistoryWeek[];
    isLoading: boolean;
    isLoadingHistory: boolean;
    isGenerating: boolean;
    activeJobId: string | null;
    jobStatusText: string | null;
    swappingRecipeId: string | null;
    errorMessage: string | null;
    loadMealPlan: (groupId: string) => Promise<void>;
    loadHistory: (groupId: string) => Promise<void>;
    restorePlanVersion: (groupId: string, planId: string) => Promise<void>;
    savePreferences: (groupId: string, payload: UpdatePreferencesPayload) => Promise<void>;
    generateWeeklyPlan: (
        groupId: string,
        options?: { includedIngredients?: string[]; count?: number }
    ) => Promise<void>;
    swapSingleRecipe: (groupId: string, recipeId: string, reason?: string) => Promise<void>;
    updateRecipeMeta: (
        groupId: string,
        recipeId: string,
        payload: UpdateRecipeMetaPayload
    ) => Promise<void>;
    importIngredientsToList: (
        listId: string,
        groupId: string,
        ingredients: RecipeIngredient[]
    ) => Promise<void>;
}

const MealPlanContext = createContext<MealPlanContextType | undefined>(undefined);

export const MealPlanProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [currentPlan, setCurrentPlan] = useState<MealPlan | null>(null);
    const [preferences, setPreferences] = useState<GroupMealPreferences | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isGenerating, setIsGenerating] = useState(false);
    const [swappingRecipeId, setSwappingRecipeId] = useState<string | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [activeJobId, setActiveJobId] = useState<string | null>(null);
    const [jobStatusText, setJobStatusText] = useState<string | null>(null);
    const [history, setHistory] = useState<MealPlanHistoryWeek[]>([]);
    const [isLoadingHistory, setIsLoadingHistory] = useState(false);

    const log = logger.scope('MealPlanCtx');
    const activeJobIdRef = useRef<string | null>(null);
    const activeGroupIdRef = useRef<string | null>(null);
    activeJobIdRef.current = activeJobId;

    const clearJobState = useCallback(() => {
        activeJobIdRef.current = null;
        setActiveJobId(null);
        setIsGenerating(false);
        setJobStatusText(null);
    }, []);

    const applyJobSnapshot = useCallback(async (job: MealPlanJobResponse) => {
        if (job.jobId !== activeJobIdRef.current) return;

        if (job.status === 'completed') {
            const plan = (job.plan as MealPlan | null) ?? null;
            if (plan) {
                setCurrentPlan(plan);
                const gid = activeGroupIdRef.current;
                if (gid) await mealPlanRepository.cachePlan(gid, plan);
            }
            clearJobState();
            setErrorMessage(null);
            return;
        }

        if (job.status === 'failed') {
            clearJobState();
            setErrorMessage(job.error || 'Failed to generate meal plan.');
            return;
        }

        const sec = Math.max(0, Math.round((job.elapsedMs ?? 0) / 1000));
        setIsGenerating(true);
        setJobStatusText(
            job.stage === 'queued'
                ? `Queued for Hermes… (${sec}s)`
                : `Hermes generating plan… (${sec}s)`
        );
    }, [clearJobState]);

    const pollActiveJob = useCallback(
        async (groupId: string, jobId: string) => {
            try {
                const job = await mealPlanRepository.getMealPlanJob(groupId, jobId);
                await applyJobSnapshot(job);
            } catch (e: any) {
                if (e?.status === 404 && activeJobIdRef.current === jobId) {
                    clearJobState();
                    setErrorMessage('Meal plan job not found.');
                }
            }
        },
        [applyJobSnapshot, clearJobState]
    );

    const loadMealPlan = useCallback(async (groupId: string) => {
        if (!groupId || groupId === 'default') return;
        if (activeGroupIdRef.current && activeGroupIdRef.current !== groupId) {
            clearJobState();
        }
        activeGroupIdRef.current = groupId;
        setIsLoading(true);
        setErrorMessage(null);
        try {
            const [prefs, plan] = await Promise.all([
                mealPlanRepository.getPreferences(groupId),
                mealPlanRepository.getCurrentPlan(groupId),
            ]);
            setPreferences(prefs);
            setCurrentPlan(plan);
        } catch (e: any) {
            log.warn('loadMealPlan:failed', { groupId, error: e });
            setErrorMessage(e?.message || 'Unable to load meal plan.');
        } finally {
            setIsLoading(false);
        }
    }, [clearJobState]);

    const savePreferences = useCallback(
        async (groupId: string, payload: UpdatePreferencesPayload) => {
            setErrorMessage(null);
            try {
                const updated = await mealPlanRepository.updatePreferences(groupId, payload);
                setPreferences(updated);
            } catch (e: any) {
                log.error('savePreferences:failed', { groupId, error: e });
                setErrorMessage(e?.message || 'Failed to save preferences.');
                throw e;
            }
        },
        []
    );

    const generateWeeklyPlan = useCallback(
        async (groupId: string, options?: { includedIngredients?: string[]; count?: number }) => {
            activeGroupIdRef.current = groupId;
            setIsGenerating(true);
            setJobStatusText('Starting Hermes job…');
            setErrorMessage(null);
            try {
                const accepted = await mealPlanRepository.startMealPlanJob(groupId, options);
                activeJobIdRef.current = accepted.jobId;
                setActiveJobId(accepted.jobId);
            } catch (e: any) {
                log.error('generateWeeklyPlan:failed', { groupId, error: e });
                clearJobState();
                setErrorMessage(e?.message || 'Failed to generate meal plan.');
                throw e;
            }
        },
        [clearJobState]
    );

    useEffect(() => {
        const unsubscribe = socketService.subscribeMealPlan((event: MealPlanSocketEvent) => {
            const currentGroupId = activeGroupIdRef.current;
            const currentJobId = activeJobIdRef.current;
            if (!currentGroupId || !currentJobId) return;

            if (event.type === 'connected') {
                void pollActiveJob(currentGroupId, currentJobId);
                return;
            }

            if (String(event.data.groupId) !== String(currentGroupId)) return;
            if (event.data.jobId !== currentJobId) return;

            if (event.type === 'status') {
                void applyJobSnapshot({
                    jobId: event.data.jobId,
                    status: event.data.status,
                    stage: event.data.stage,
                    elapsedMs: event.data.elapsedMs,
                });
            } else if (event.type === 'completed') {
                void applyJobSnapshot({
                    jobId: event.data.jobId,
                    status: 'completed',
                    elapsedMs: event.data.elapsedMs,
                    plan: event.data.plan,
                });
            } else if (event.type === 'failed') {
                void applyJobSnapshot({
                    jobId: event.data.jobId,
                    status: 'failed',
                    error: event.data.error,
                });
            }
        });

        return unsubscribe;
    }, [applyJobSnapshot, pollActiveJob]);

    useEffect(() => {
        const groupId = activeGroupIdRef.current;
        if (!groupId || !activeJobId) return;

        void pollActiveJob(groupId, activeJobId);
        const timer = setInterval(() => {
            void pollActiveJob(groupId, activeJobId);
        }, POLL_INTERVAL_MS);

        return () => clearInterval(timer);
    }, [activeJobId, pollActiveJob]);

    const swapSingleRecipe = useCallback(
        async (groupId: string, recipeId: string, reason?: string) => {
            setSwappingRecipeId(recipeId);
            setErrorMessage(null);
            try {
                const replacement = await mealPlanRepository.swapRecipe(groupId, recipeId, reason);
                setCurrentPlan((prev) => {
                    if (!prev) return prev;
                    return {
                        ...prev,
                        recipes: prev.recipes.map((r) => (r.id === recipeId ? replacement : r)),
                    };
                });
            } catch (e: any) {
                log.error('swapSingleRecipe:failed', { groupId, recipeId, error: e });
                setErrorMessage(e?.message || 'Failed to swap recipe.');
                throw e;
            } finally {
                setSwappingRecipeId(null);
            }
        },
        []
    );

    const updateRecipeMeta = useCallback(
        async (groupId: string, recipeId: string, payload: UpdateRecipeMetaPayload) => {
            setErrorMessage(null);
            try {
                const updated = await mealPlanRepository.updateRecipeMeta(groupId, recipeId, payload);
                setCurrentPlan((prev) => {
                    if (!prev) return prev;
                    return {
                        ...prev,
                        recipes: prev.recipes.map((r) => (r.id === recipeId ? updated : r)),
                    };
                });
            } catch (e: any) {
                log.error('updateRecipeMeta:failed', { groupId, recipeId, error: e });
                setErrorMessage(e?.message || 'Failed to update recipe.');
                throw e;
            }
        },
        []
    );

    const importIngredientsToList = useCallback(
        async (listId: string, groupId: string, ingredients: RecipeIngredient[]) => {
            setErrorMessage(null);
            try {
                await mealPlanRepository.addIngredientsToList(listId, groupId, ingredients);
            } catch (e: any) {
                log.error('importIngredientsToList:failed', { listId, groupId, error: e });
                setErrorMessage(e?.message || 'Failed to add ingredients to list.');
                throw e;
            }
        },
        []
    );

    const loadHistory = useCallback(async (groupId: string) => {
        if (!groupId || groupId === 'default') return;
        setIsLoadingHistory(true);
        setErrorMessage(null);
        try {
            const weeks = await mealPlanRepository.getHistory(groupId);
            setHistory(Array.isArray(weeks) ? weeks : []);
        } catch (e: any) {
            log.warn('loadHistory:failed', { groupId, error: e });
            setErrorMessage(e?.message || 'Unable to load meal plan history.');
        } finally {
            setIsLoadingHistory(false);
        }
    }, []);

    const restorePlanVersion = useCallback(
        async (groupId: string, planId: string) => {
            setErrorMessage(null);
            try {
                const restored = await mealPlanRepository.restoreVersion(groupId, planId);
                setCurrentPlan(restored);
                const weeks = await mealPlanRepository.getHistory(groupId);
                setHistory(Array.isArray(weeks) ? weeks : []);
            } catch (e: any) {
                log.error('restorePlanVersion:failed', { groupId, planId, error: e });
                setErrorMessage(e?.message || 'Failed to restore meal plan version.');
                throw e;
            }
        },
        []
    );

    return (
        <MealPlanContext.Provider
            value={{
                currentPlan,
                preferences,
                history,
                isLoading,
                isLoadingHistory,
                isGenerating,
                activeJobId,
                jobStatusText,
                swappingRecipeId,
                errorMessage,
                loadMealPlan,
                loadHistory,
                restorePlanVersion,
                savePreferences,
                generateWeeklyPlan,
                swapSingleRecipe,
                updateRecipeMeta,
                importIngredientsToList,
            }}
        >
            {children}
        </MealPlanContext.Provider>
    );
};

export const useMealPlan = () => {
    const ctx = useContext(MealPlanContext);
    if (!ctx) throw new Error('useMealPlan must be used within a MealPlanProvider');
    return ctx;
};