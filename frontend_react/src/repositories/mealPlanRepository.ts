import AsyncStorage from '@react-native-async-storage/async-storage';
import { mealPlanApiClient } from '@/services/api/mealPlanApiClient';
import {
    GroupMealPreferences,
    MealPlan,
    MealPlanRecipe,
    RecipeIngredient,
    UpdatePreferencesPayload,
} from '@/types/models';
import { logger } from '@/utils/logger';

const cacheKey = (groupId: string) => `meal_plan_cache_${groupId}`;
const prefsCacheKey = (groupId: string) => `meal_prefs_cache_${groupId}`;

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
}

export const mealPlanRepository = new MealPlanRepository();