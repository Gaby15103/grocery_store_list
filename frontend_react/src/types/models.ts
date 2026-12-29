// ==========================================================================
// 1. User Models
// ==========================================================================

import {MealPlanJobStatus} from "@/services/api/mealPlanApiClient";

export interface User {
    email: string;
    firstName: string;
    lastName: string;
    authorizedDevices: string[];
    isCurrentDeviceVerified: boolean;
}

export interface UserProfile {
    email: string;
    firstName: string;
    lastName: string;
}

// ==========================================================================
// 2. Grocery Group Model
// ==========================================================================

export interface GroceryGroup {
    id: string;
    name: string;
    ownerId: string;
    isShared: boolean;
}

export const GroceryGroupModel = {
    fromJson(json: any): GroceryGroup {
        return {
            id: json?.id?.toString() ?? '',
            name: json?.name ?? 'Unknown Group',
            ownerId: json?.ownerId?.toString() ?? '',
            isShared: !!json?.UserGroup,
        };
    },

    toJson(group: GroceryGroup): Record<string, any> {
        return {
            id: group.id,
            name: group.name,
            ownerId: group.ownerId,
        };
    }
};

// ==========================================================================
// 3. Grocery List Model
// ==========================================================================

export interface GroceryList {
    id: string;
    name: string;
    groupId: string;
    createdAt: Date;
    isArchived: boolean;
}

export const GroceryListModel = {
    fromJson(json: any): GroceryList {
        return {
            id: json?.id as string,
            name: json?.name as string,
            groupId: (json?.GroupId || json?.groupId) as string, // Safeguards Sequelize casing
            createdAt: json?.createdAt ? new Date(json.createdAt) : new Date(),
            isArchived: json?.isArchived ?? false,
        };
    },

    toJson(list: GroceryList): Record<string, any> {
        return {
            id: list.id,
            name: list.name,
            group_id: list.groupId, // Preserves your database snake_case contract
            created_at: list.createdAt.toISOString(),
            is_archived: list.isArchived,
        };
    }
};

// ==========================================================================
// 4. Grocery Item Model & Enums
// ==========================================================================

export type ItemStatus = 'pending' | 'bought' | 'discarded';
export type ItemSortType = 'alphabetical'| 'created'| 'status'| 'hasNote'| 'hasImage';
export type StoreType = 'grocery' | 'costco';

export interface GroceryItem {
    id?: string;
    name: string;
    status: ItemStatus;
    createdAt: Date;
    listId: string;
    groupId: string;
    addedBy?: string;
    modifiedBy?: string;
    note?: string;
    imagePath?: string;
    TypeId: number
    type?: Type | null;
    storeType: StoreType;
}
export interface Type {
    id?: number;
    name: string;
}
export const GroceryItemModel = {
    fromJson(json: any): GroceryItem {
        return {
            id: json?.id,
            name: json?.name ?? 'Unknown',
            // Checks both PascalCase (Sequelize) and camelCase cross-matching
            listId: json?.ListId?.toString() ?? json?.listId?.toString() ?? '',
            groupId: json?.GroupId?.toString() ?? json?.groupId?.toString() ?? '',
            status: json?.status === 'bought' || json?.status === 'discarded' ? json.status : 'pending',
            createdAt: json?.createdAt ? new Date(json.createdAt) : new Date(),
            note: json?.note,
            imagePath: json?.imagePath,
            addedBy: json?.addedBy,
            modifiedBy: json?.modifiedBy,
            TypeId: json?.TypeId,
            storeType: json?.storeType === 'costco' ? 'costco' : 'grocery',
        };
    },

    toJson(item: GroceryItem): Record<string, any> {
        return {
            id: item.id,
            name: item.name,
            status: item.status,
            createdAt: item.createdAt.toISOString(),
            listId: item.listId,
            groupId: item.groupId,
            note: item.note,
            imagePath: item.imagePath,
            TypeId: item.TypeId,
            storeType: item.storeType,
        };
    }
};

// ==========================================================================
// 5. Sync Task Model (For Offline Processing Queue)
// ==========================================================================

export interface SyncTask {
    method: 'POST' | 'PUT' | 'DELETE' | 'PATCH';
    path: string;
    body: Record<string, any> | null;
    timestamp: Date;
}

// ==========================================================================
// 6. Meal Plan Models
// ==========================================================================

export type SpiceLevel = 'none' | 'mild' | 'medium' | 'hot';

export interface GroupMealPreferences {
    id: string;
    GroupId: string;
    mealPlanEnabled: boolean;
    dislikes: string[];
    preferredStyles: string[];
    pantryItems?: string[];
    mustUseIngredients?: string[];
    spiceLevel: SpiceLevel;
    minProtein: number | null;
    maxCalories: number | null;
}

export interface RecipeIngredient {
    name: string;
    qty?: string;
    unit?: string;
    note?: string;
    typeId?: number | null;
    storeType?: StoreType;
}

export interface MealPlanRecipe {
    id: string;
    MealPlanId: string;
    title: string;
    style?: string | null;
    prepMin?: number | null;
    sourceUrl: string | null;
    notes?: string | null;
    calories: number | null;
    proteinG: number | null;
    spiceLevel: SpiceLevel | null;
    isLocked: boolean;
    ingredientsJson: RecipeIngredient[];
}

export interface MealPlan {
    id: string;
    GroupId: string;
    weekStart: string;
    status: 'active' | 'archived';
    recipes: MealPlanRecipe[];
}

export interface UpdatePreferencesPayload {
    dislikes?: string[];
    preferredStyles?: string[];
    pantryItems?: string[];
    mustUseIngredients?: string[];
    spiceLevel?: SpiceLevel;
    minProtein?: number | null;
    maxCalories?: number | null;
}

export interface UpdateRecipeMetaPayload {
    title?: string;
    sourceUrl?: string | null;
    notes?: string | null;
    isLocked?: boolean;
    ingredientsJson?: RecipeIngredient[];
}

export interface MealPlanJobResponse {
    jobId: string;
    status: MealPlanJobStatus;
    stage?: string;
    elapsedMs?: number;
    error?: string | null;
    plan?: unknown;
}

export interface GenerateMealPlanRequest {
    count?: number;
    includedIngredients?: string[];
}

export interface MealPlanHistoryVersion {
    id: string;
    weekStart: string;
    status: 'active' | 'archived';
    createdAt: string;
    recipesCount: number;
    recipes: MealPlanRecipe[];
}

export interface MealPlanHistoryWeek {
    weekStart: string;
    versions: MealPlanHistoryVersion[];
}

export const MealPlanModel = {
    fromJson(json: any): MealPlan {
        return {
            id: json?.id?.toString() ?? '',
            GroupId: (json?.GroupId ?? json?.groupId ?? '').toString(),
            weekStart: json?.weekStart ?? '',
            status: json?.status === 'archived' ? 'archived' : 'active',
            recipes: Array.isArray(json?.recipes)
                ? json.recipes.map((r: any): MealPlanRecipe => ({
                    id: r?.id?.toString() ?? '',
                    MealPlanId: (r?.MealPlanId ?? r?.mealPlanId ?? json?.id ?? '').toString(),
                    title: r?.title ?? 'Recette',
                    style: r?.style ?? null,
                    prepMin: r?.prepMin ?? null,
                    sourceUrl: r?.sourceUrl ?? null,
                    notes: r?.notes ?? null,
                    calories: r?.calories ?? null,
                    proteinG: r?.proteinG ?? null,
                    spiceLevel: r?.spiceLevel ?? null,
                    isLocked: Boolean(r?.isLocked),
                    ingredientsJson: Array.isArray(r?.ingredientsJson) ? r.ingredientsJson : [],
                }))
                : [],
        };
    },
};