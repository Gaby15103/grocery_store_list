import {groupRepository} from './groupRepository';
import {groupApiClient} from "@/services/api/groupApiClient";
import {itemApiClient} from "@/services/api/itemApiClient";
import {GroceryItem, ItemStatus, StoreType, Type} from "@/types/models";

// Interface defining the cross-platform React Native file references
export interface FilePayload {
    uri: string;
    name: string;
    type: string;
}

class ItemRepository {

    private async _isShared(groupId: string): Promise<boolean> {
        console.log(`DEBUG: Entrée dans _isShared pour ${groupId}`);
        if (groupId === 'default') {
            return false;
        }

        const cachedGroups = await groupRepository.getCachedGroups();
        let group = cachedGroups.find(g => g.id === groupId);

        if (!group) {
            try {
                group = await groupApiClient.fetchGroup(groupId);
            } catch (e) {
                console.error("Repository: Failed to fetch group data remotely", e);
                return false;
            }
        }

        return group ? (group.isShared || false) : false;
    }

    /**
     * GET: Absolute truth from server
     */
    async getItems(listId: string, groupId: string): Promise<GroceryItem[]> {
        return await itemApiClient.fetchItems(listId);
    }

    /**
     * GET: Type List
     */
    async getTypes(): Promise<Type[]> {
        return await itemApiClient.fetchItemTypes();
    }

    /**
     * POST: Creates item on server and gets the Real ID
     */
    async addItemToList({
                            name,
                            listId,
                            groupId,
                            note,
                            imageFile,
                            typeId,
                            storeType
                        }: {
        name: string;
        listId: string;
        groupId: string;
        note?: string;
        imageFile?: FilePayload;
        typeId: number;
        storeType: StoreType;
    }): Promise<void> {
        if (!(await this._isShared(groupId))) return;

        let finalImagePath: string | undefined;
        console.log('image file', JSON.stringify(imageFile));
        if (imageFile) {
            const uploadedPath = await itemApiClient.uploadImage(imageFile as any);
            if (uploadedPath) finalImagePath = uploadedPath;
        }

        const newItem: GroceryItem = {
            createdAt: new Date(),
            status: "pending",
            name,
            listId,
            groupId,
            note,
            TypeId: typeId,
            storeType
        };

        const serverItem = await itemApiClient.addItem(newItem);
        newItem.id = serverItem.id;
    }

    async importIngredientsToList(
        listId: string,
        groupId: string,
        ingredients: Array<{
            name: string;
            qty?: string;
            unit?: string;
            note?: string | null;
            typeId?: number | null;
            storeType?: StoreType;
        }>
    ): Promise<GroceryItem[]> {
        if (!ingredients.length) return [];
        if (!(await this._isShared(groupId))) return [];

        return await itemApiClient.bulkAddItems(
            listId,
            groupId,
            ingredients.map((ing) => ({
                name: ing.name.trim(),
                qty: ing.qty ?? '',
                unit: ing.unit ?? '',
                note: ing.note ?? null,
                typeId: ing.typeId ?? null,
                storeType: ing.storeType === 'costco' ? 'costco' : 'grocery',
            }))
        );
    }

    /**
     * PUT: Update the item
     */
    async updateItem(item: GroceryItem, groupId: string): Promise<void> {
        if (await this._isShared(groupId)) {
            await itemApiClient.updateItem(item, groupId);
        }
    }

    async updateItemDetails({
                                item,
                                newName,
                                newNote,
                                newImageFile,
                                shouldClearImage = false,
                                groupId,
                                typeId,
                                storeType
                            }: {
        item: GroceryItem;
        newName: string;
        newNote?: string;
        newImageFile?: FilePayload;
        shouldClearImage?: boolean;
        groupId: string;
        typeId: number;
        storeType: StoreType;
    }): Promise<void> {
        item.name = newName;
        item.note = newNote;
        item.TypeId = typeId;
        item.storeType = storeType;

        if (!(await this._isShared(groupId))) {
            if (shouldClearImage) {
                item.imagePath = undefined;
            } else if (newImageFile) {
                item.imagePath = newImageFile.uri;
            }
            return;
        }

        if (shouldClearImage) {
            item.imagePath = undefined;
        } else if (newImageFile) {
            console.log(newImageFile);
            const uploadedPath = await itemApiClient.uploadImage(newImageFile as any);
            if (uploadedPath) {
                item.imagePath = uploadedPath;
            }
        }

        await itemApiClient.updateItem(item, groupId);
    }

    /**
     * DELETE: Remove from server
     */
    async deleteItem(item: GroceryItem, groupId: string): Promise<void> {
        const shared = await this._isShared(groupId);
        if (shared && item.id) {
            await itemApiClient.deleteItem(item.id, item.name, item.listId, groupId);
        }
    }
}

export const itemRepository = new ItemRepository();