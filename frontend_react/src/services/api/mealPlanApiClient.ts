import { BaseApi } from './baseApi';
import {
    GroupMealPreferences,
    MealPlan,
    MealPlanRecipe,
    RecipeIngredient,
    UpdatePreferencesPayload,
} from '@/types/models';

class MealPlanApiClient extends BaseApi {
    async getPreferences(groupId: string): Promise<GroupMealPreferences> {
        return this.request<GroupMealPreferences>({
            method: 'GET',
            path: `/groups/${groupId}/meal-plans/preferences`,
        });
    }

    async updatePreferences(
        groupId: string,
        payload: UpdatePreferencesPayload
    ): Promise<GroupMealPreferences> {
        return this.request<GroupMealPreferences>({
            method: 'PUT',
            path: `/groups/${groupId}/meal-plans/preferences`,
            body: payload,
        });
    }

    async getCurrentPlan(groupId: string): Promise<MealPlan | null> {
        return this.request<MealPlan | null>({
            method: 'GET',
            path: `/groups/${groupId}/meal-plans/current`,
        });
    }

    async generatePlan(
        groupId: string,
        options?: { includedIngredients?: string[]; count?: number }
    ): Promise<MealPlan> {
        return this.request<MealPlan>({
            method: 'POST',
            path: `/groups/${groupId}/meal-plans/generate`,
            body: {
                count: options?.count ?? 5,
                includedIngredients: options?.includedIngredients ?? [],
            },
        });
    }

    async swapRecipe(
        groupId: string,
        recipeId: string,
        reason?: string
    ): Promise<MealPlanRecipe> {
        return this.request<MealPlanRecipe>({
            method: 'POST',
            path: `/groups/${groupId}/meal-plans/recipes/${recipeId}/swap`,
            body: { reason: reason ?? '' },
        });
    }

    async bulkAddIngredients(
        listId: string,
        groupId: string,
        items: RecipeIngredient[]
    ): Promise<any[]> {
        return this.request<any[]>({
            method: 'POST',
            path: `/lists/${listId}/items/bulk`,
            body: { groupId, items },
        });
    }
}

export const mealPlanApiClient = new MealPlanApiClient();