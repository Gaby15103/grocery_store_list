import { BaseApi } from './baseApi';
import {
    GenerateMealPlanRequest,
    GroupMealPreferences,
    MealPlan, MealPlanHistoryWeek, MealPlanJobResponse,
    MealPlanRecipe,
    RecipeIngredient,
    UpdatePreferencesPayload, UpdateRecipeMetaPayload,
} from '@/types/models';

export type MealPlanJobStatus = 'queued' | 'running' | 'completed' | 'failed';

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

    async generateMealPlanJob(
        groupId: string,
        body: GenerateMealPlanRequest = {}
    ): Promise<{ jobId: string; status: MealPlanJobStatus }> {
        return this.request<{ jobId: string; status: MealPlanJobStatus }>({
            method: 'POST',
            path: `/groups/${groupId}/meal-plans/generate`,
            body: {
                count: body.count ?? 5,
                includedIngredients: body.includedIngredients ?? [],
            },
        });
    }

    async getMealPlanJob(groupId: string, jobId: string): Promise<MealPlanJobResponse> {
        return this.request<MealPlanJobResponse>({
            method: 'GET',
            path: `/groups/${groupId}/meal-plans/jobs/${jobId}`,
        });
    }

    async updateRecipeMeta(
        groupId: string,
        recipeId: string,
        payload: UpdateRecipeMetaPayload
    ): Promise<MealPlanRecipe> {
        return this.request<MealPlanRecipe>({
            method: 'PATCH',
            path: `/groups/${groupId}/meal-plans/recipes/${recipeId}`,
            body: payload,
        });
    }

    async swapRecipe(
        groupId: string,
        recipeId: string,
        reason?: string,
        reasonCode?: 'too_similar' | 'too_spicy' | 'too_long'
    ): Promise<MealPlanRecipe> {
        return this.request<MealPlanRecipe>({
            method: 'POST',
            path: `/groups/${groupId}/meal-plans/recipes/${recipeId}/swap`,
            body: { reason: reason ?? '', reasonCode: reasonCode ?? 'too_similar' },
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

    async getHistory(groupId: string): Promise<MealPlanHistoryWeek[]> {
        return this.request<MealPlanHistoryWeek[]>({
            method: 'GET',
            path: `/groups/${groupId}/meal-plans/history`,
        });
    }

    async restoreVersion(groupId: string, planId: string): Promise<MealPlan> {
        return this.request<MealPlan>({
            method: 'POST',
            path: `/groups/${groupId}/meal-plans/${planId}/restore`,
        });
    }

    async exportRecipeToApp(groupId: string, param2: {
        title: string;
        sourceUrl: string | null;
        calories: number | null;
        proteinG: number | null;
        spiceLevel: "none" | "mild" | "medium" | "hot" | null;
        notes: string | null;
        steps: any[];
        ingredients: { name: string; qty: string; unit: string; storeType: string }[]
    }) {
        throw new Error("Not implemented");
    }
}

export const mealPlanApiClient = new MealPlanApiClient();