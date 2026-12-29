import AsyncStorage from '@react-native-async-storage/async-storage';
import { mealPlanApiClient } from '@/services/api/mealPlanApiClient';
import {
    GroupMealPreferences,
    MealPlan, MealPlanHistoryWeek,
    MealPlanRecipe,
    RecipeIngredient,
    UpdatePreferencesPayload, UpdateRecipeMetaPayload,
} from '@/types/models';
import { logger } from '@/utils/logger';

const cacheKey = (groupId: string) => `meal_plan_cache_${groupId}`;
const prefsCacheKey = (groupId: string) => `meal_prefs_cache_${groupId}`;
const historyCacheKey = (groupId: string) => `meal_plan_history_cache_${groupId}`;

class MealPlanRepository {
    private readonly log = logger.scope('MealPlanRepo');

    async getPreferences(groupId: string): Promise<GroupMealPreferences> {
        try {
            const prefs = await mealPlanApiClient.getPreferences(groupId);
            await AsyncStorage.setItem(prefsCacheKey(groupId), JSON.stringify(prefs));
            return prefs;
        } catch (e) {
            const cached = await AsyncStorage.getItem(prefsCacheKey(groupId));
            if (cached) {
                this.log.warn('getPreferences:cached', { groupId });
                return JSON.parse(cached) as GroupMealPreferences;
            }
            throw e;
        }
    }

    async updatePreferences(
        groupId: string,
        payload: UpdatePreferencesPayload
    ): Promise<GroupMealPreferences> {
        const updated = await mealPlanApiClient.updatePreferences(groupId, payload);
        await AsyncStorage.setItem(prefsCacheKey(groupId), JSON.stringify(updated));
        return updated;
    }

    async getCurrentPlan(groupId: string): Promise<MealPlan | null> {
        try {
            const plan = await mealPlanApiClient.getCurrentPlan(groupId);
            await AsyncStorage.setItem(cacheKey(groupId), JSON.stringify(plan));
            return plan;
        } catch (e) {
            const cached = await AsyncStorage.getItem(cacheKey(groupId));
            if (cached) {
                this.log.warn('getCurrentPlan:cached', { groupId });
                return JSON.parse(cached) as MealPlan | null;
            }
            throw e;
        }
    }

    async generatePlan(
        groupId: string,
        options?: { includedIngredients?: string[]; count?: number }
    ): Promise<MealPlan> {
        const plan = await mealPlanApiClient.generatePlan(groupId, options);
        await AsyncStorage.setItem(cacheKey(groupId), JSON.stringify(plan));
        return plan;
    }

    async startMealPlanJob(
        groupId: string,
        options?: { includedIngredients?: string[]; count?: number }
    ) {
        return mealPlanApiClient.generateMealPlanJob(groupId, {
            count: options?.count ?? 5,
            includedIngredients: options?.includedIngredients ?? [],
        });
    }

    async getMealPlanJob(groupId: string, jobId: string) {
        return mealPlanApiClient.getMealPlanJob(groupId, jobId);
    }

    async cachePlan(groupId: string, plan: MealPlan | null): Promise<void> {
        await AsyncStorage.setItem(cacheKey(groupId), JSON.stringify(plan));
    }

    async updateRecipeMeta(
        groupId: string,
        recipeId: string,
        payload: UpdateRecipeMetaPayload
    ): Promise<MealPlanRecipe> {
        const updated = await mealPlanApiClient.updateRecipeMeta(groupId, recipeId, payload);

        const raw = await AsyncStorage.getItem(cacheKey(groupId));
        if (raw) {
            try {
                const cached = JSON.parse(raw) as MealPlan | null;
                if (cached?.recipes) {
                    cached.recipes = cached.recipes.map((r) => (r.id === recipeId ? updated : r));
                    await AsyncStorage.setItem(cacheKey(groupId), JSON.stringify(cached));
                }
            } catch {

            }
        }

        return updated;
    }

    async swapRecipe(
        groupId: string,
        recipeId: string,
        reason?: string
    ): Promise<MealPlanRecipe> {
        return mealPlanApiClient.swapRecipe(groupId, recipeId, reason);
    }

    async addIngredientsToList(
        listId: string,
        groupId: string,
        ingredients: RecipeIngredient[]
    ): Promise<void> {
        await mealPlanApiClient.bulkAddIngredients(listId, groupId, ingredients);
    }

    async getHistory(groupId: string): Promise<MealPlanHistoryWeek[]> {
        try {
            const weeks = await mealPlanApiClient.getHistory(groupId);
            await AsyncStorage.setItem(historyCacheKey(groupId), JSON.stringify(weeks));
            return weeks;
        } catch (e) {
            const cached = await AsyncStorage.getItem(historyCacheKey(groupId));
            if (cached) {
                this.log.warn('getHistory:cached', { groupId });
                return JSON.parse(cached) as MealPlanHistoryWeek[];
            }
            throw e;
        }
    }

    async restoreVersion(groupId: string, planId: string): Promise<MealPlan> {
        const restored = await mealPlanApiClient.restoreVersion(groupId, planId);
        await AsyncStorage.setItem(cacheKey(groupId), JSON.stringify(restored));
        return restored;
    }
}

export const mealPlanRepository = new MealPlanRepository();