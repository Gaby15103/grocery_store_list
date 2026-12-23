import React, { createContext, useContext, useState, useCallback } from 'react';
import { mealPlanRepository } from '@/repositories/mealPlanRepository';
import {
    GroupMealPreferences,
    MealPlan,
    RecipeIngredient,
    UpdatePreferencesPayload,
} from '@/services/api/mealPlanApiClient';
import { logger } from '@/utils/logger';

interface MealPlanContextType {
    currentPlan: MealPlan | null;
    preferences: GroupMealPreferences | null;
    isLoading: boolean;
    isGenerating: boolean;
    swappingRecipeId: string | null;
    errorMessage: string | null;
    loadMealPlan: (groupId: string) => Promise<void>;
    savePreferences: (groupId: string, payload: UpdatePreferencesPayload) => Promise<void>;
    generateWeeklyPlan: (
        groupId: string,
        options?: { includedIngredients?: string[]; count?: number }
    ) => Promise<void>;
    swapSingleRecipe: (groupId: string, recipeId: string, reason?: string) => Promise<void>;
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
    const log = logger.scope('MealPlanCtx');

    const loadMealPlan = useCallback(async (groupId: string) => {
        if (!groupId || groupId === 'default') return;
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
    }, []);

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
            setIsGenerating(true);
            setErrorMessage(null);
            try {
                const plan = await mealPlanRepository.generatePlan(groupId, options);
                setCurrentPlan(plan);
            } catch (e: any) {
                log.error('generateWeeklyPlan:failed', { groupId, error: e });
                setErrorMessage(e?.message || 'Failed to generate meal plan.');
                throw e;
            } finally {
                setIsGenerating(false);
            }
        },
        []
    );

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

    return (
        <MealPlanContext.Provider
            value={{
                currentPlan,
                preferences,
                isLoading,
                isGenerating,
                swappingRecipeId,
                errorMessage,
                loadMealPlan,
                savePreferences,
                generateWeeklyPlan,
                swapSingleRecipe,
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