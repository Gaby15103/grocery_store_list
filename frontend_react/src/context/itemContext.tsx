import React, {createContext, useContext, useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {GroceryItem, ItemStatus, GroceryItemModel, StoreType, Type} from '@/types/models';
import { logger } from '@/utils/logger';
import {FilePayload, itemRepository} from "@/repositories/itemRepository";

export type ItemSortType = 'alphabetical' | 'created' | 'status' | 'byType' | 'hasNote' | 'hasImage';

interface ItemContextType {
    currentItems: GroceryItem[];
    itemTypes: Type[];
    isLoading: boolean;
    errorMessage: string | null;
    currentListId: string | null;
    currentSort: ItemSortType;
    isInverse: boolean;
    setOpenedList: (listId: string | null) => void;
    applySort: () => Promise<void>
    setSort: (type: ItemSortType, inverse?: boolean) => Promise<void>;
    loadItems: (listId: string, groupId: string) => Promise<void>;
    loadTypes: () => Promise<void>;
    addItem: (params: {
        name: string;
        listId: string;
        groupId: string;
        note?: string;
        imageFile?: FilePayload;
        typeId: number;
        storeType?: StoreType;
    }) => Promise<void>;
    importIngredients: (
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
    ) => Promise<void>;
    toggleStatus: (item: GroceryItem, groupId: string, forceStatus?: ItemStatus) => Promise<void>;
    removeItem: (item: GroceryItem, groupId: string) => Promise<void>;
    updateItemDetails: (params: {
        item: GroceryItem;
        newName: string;
        newNote?: string;
        newImageFile?: FilePayload;
        shouldClearImage?: boolean;
        groupId?: string;
        typeId: number;
        storeType?: StoreType;
    }) => Promise<void>;
    syncFromSocket: (eventType: string, data: any) => void;
}

const ItemContext = createContext<ItemContextType | undefined>(undefined);

export const ItemProvider: React.FC<{ children: React.ReactNode }> = ({children}) => {
    const [currentItems, setCurrentItems] = useState<GroceryItem[]>([]);
    const [types, setTypes] = useState<Type[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [currentListId, setCurrentListId] = useState<string | null>(null);
    const [currentSort, setCurrentSort] = useState<ItemSortType>('created');
    const [isInverse, setIsInverse] = useState<boolean>(false);
    const log = logger.scope('ItemCtx');

    const setOpenedList = (listId: string | null) => {
        setCurrentListId(listId);
        log.debug('openedList', { listId });
    };

    const loadTypes = async () => {
        try {
            const fetchedTypes = await itemRepository.getTypes();
            setTypes(fetchedTypes);
        } catch (e) {
            log.error('loadTypes:failed', e);
        }
    };

    const _sortItems = (items: GroceryItem[], sortType: ItemSortType, inverse: boolean): GroceryItem[] => {
        log.dedupe(`sort:${sortType}:${inverse}`, 2000, 'sortItems', { sortType, inverse, count: items.length });
        return [...items].sort((a, b) => {
            let cmp = 0;
            switch (sortType) {
                case 'alphabetical':
                    cmp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
                    break;
                case 'status': {
                    // Sort weights: pending (1) first, then bought (2), then discarded (3)
                    const statusOrder: Record<string, number> = {pending: 1, bought: 2, discarded: 3};
                    cmp = (statusOrder[a.status] || 0) - (statusOrder[b.status] || 0);
                    break;
                }
                case 'byType': {
                    const idA = a.type?.id ?? 0;
                    const idB = b.type?.id ?? 0;

                    cmp = idA - idB;
                    break;
                }
                case 'hasNote':
                    cmp = (b.note?.trim().length ?? 0) - (a.note?.trim().length ?? 0);
                    break;
                case 'hasImage': {
                    const aHas = a.imagePath ? 1 : 0;
                    const bHas = b.imagePath ? 1 : 0;
                    cmp = bHas - aHas;
                    break;
                }
                case 'created':
                default:
                    cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
                    break;
            }
            return inverse ? -cmp : cmp;
        });
    };
    const applySort = async () => {
        setCurrentItems(prev => _sortItems(prev, currentSort, isInverse));
    }

    const setSort = async (type: ItemSortType, inverse?: boolean) => {
        const targetInverse = inverse !== undefined ? inverse : isInverse;
        setCurrentSort(type);
        setIsInverse(targetInverse);

        await AsyncStorage.setItem('sort_type', type);
        await AsyncStorage.setItem('sort_inverse', String(targetInverse));

        setCurrentItems(prev => _sortItems(prev, type, targetInverse));
    };

    /**
     * Realtime socket event gateway
     */
    const syncFromSocket = (eventType: string, data: any) => {
        const incomingListId = data?.listId?.toString() ?? data?.ListId?.toString();
        if (currentListId !== incomingListId) return;

        const socketItem = GroceryItemModel.fromJson(data);

        setCurrentItems(prev => {
            let updated = [...prev];

            switch (eventType) {
                case 'item_added': {
                    const exists = updated.some(i => i.id === socketItem.id || (!i.id && i.name === socketItem.name));
                    if (!exists) {
                        updated.unshift(socketItem);
                    } else if (socketItem.id) {
                        const tempIndex = updated.findIndex(i => !i.id && i.name === socketItem.name);
                        if (tempIndex !== -1) updated[tempIndex] = socketItem;
                    }
                    break;
                }
                case 'item_updated': {
                    const index = updated.findIndex(i => i.id === socketItem.id);
                    if (index !== -1) updated[index] = socketItem;
                    break;
                }
                case 'item_removed':
                case 'item_deleted': {
                    updated = updated.filter(i => i.id !== socketItem.id);
                    break;
                }
            }

            return _sortItems(updated, currentSort, isInverse);
        });
    };

    /**
     * STANDARD FETCH
     */
    const loadItems = async (listId: string, groupId: string) => {
        if (!listId) {
            log.warn('loadItems:skipped-missing-listId', { listId, groupId });
            return;
        }
        setIsLoading(true);
        setErrorMessage(null);
        try {
            const items = await itemRepository.getItems(listId, groupId);
            setCurrentItems(_sortItems(items, currentSort, isInverse));
        } catch (e) {
            log.warn('loadItems:offline-fallback', { listId, groupId, error: e });
            setErrorMessage("Offline: Showing cached items.");
        } finally {
            setIsLoading(false);
        }
    };

    /**
     * OPTIMISTIC ADD ITEM
     */
    const addItem = async ({
                               name,
                               listId,
                               groupId,
                               note,
                               imageFile,
                               typeId,
                               storeType = 'grocery',
                           }: {
        name: string;
        listId: string;
        groupId: string;
        note?: string;
        imageFile?: FilePayload;
        typeId: number;
        storeType?: StoreType;
    }) => {
        const tempItem: GroceryItem = {
            name,
            listId,
            groupId,
            status: 'pending',
            createdAt: new Date(),
            note,
            TypeId: typeId,
            storeType,
        };

        // UI Updates instantly
        setCurrentItems(prev => [tempItem, ...prev]);

        try {
            await itemRepository.addItemToList({name, listId, groupId, note, imageFile, typeId,storeType});
            await loadItems(listId, groupId);
        } catch (error: any) {
            if (error.message?.includes("queued") || error.message?.includes("Offline")) {
                // Graceful fallback: Actions will sync later on
            } else {
                setCurrentItems(prev => prev.filter(i => i !== tempItem));
                setErrorMessage("Failed to add item.");
            }
        }
    };

    const importIngredients = async (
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
    ) => {
        if (!ingredients.length) return;
        setIsLoading(true);
        setErrorMessage(null);
        try {
            await itemRepository.importIngredientsToList(listId, groupId, ingredients);
            await loadItems(listId, groupId);
        } catch (e: any) {
            setErrorMessage(`Import failed: ${e.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    /**
     * OPTIMISTIC STATUS TOGGLE
     */
    const toggleStatus = async (item: GroceryItem, groupId: string, forceStatus?: ItemStatus) => {
        const oldStatus = item.status;
        let targetStatus: ItemStatus = oldStatus === 'bought' ? 'pending' : 'bought';

        if (forceStatus) {
            targetStatus = forceStatus;
        }

        // Apply mutation instantly locally
        setCurrentItems(prev =>
            prev.map(i => (i.id === item.id ? {...i, status: targetStatus} : i))
        );

        try {
            await itemRepository.updateItem({...item, status: targetStatus}, groupId);
            setErrorMessage(null);
        } catch (error: any) {
            if (error.message?.includes("queued") || error.message?.includes("Offline")) {
                // Item holds updated state pending background processing
            } else {
                // Rollback on server error rejection
                setCurrentItems(prev =>
                    prev.map(i => (i.id === item.id ? {...i, status: oldStatus} : i))
                );
                setErrorMessage("Sync failed: Server rejected the change.");
            }
        }
    };

    /**
     * OPTIMISTIC ITEM REMOVAL
     */
    const removeItem = async (item: GroceryItem, groupId: string) => {
        let originalIndex = -1;
        const targetListId = item.listId ?? currentListId;

        setCurrentItems(prev => {
            originalIndex = prev.findIndex(i => i.id === item.id);
            return prev.filter(i => i.id !== item.id);
        });

        try {
            await itemRepository.deleteItem(item, groupId);
            if (targetListId) {
                await loadItems(targetListId, groupId ?? 'default');
            }
        } catch (error: any) {
            if (error.message?.includes("queued") || error.message?.includes("Offline")) {
            } else {
                setCurrentItems(prev => {
                    const rolledBack = [...prev];
                    if (originalIndex !== -1) rolledBack.splice(originalIndex, 0, item);
                    return rolledBack;
                });
                setErrorMessage("Could not delete item.");
            }
        }
    };

    /**
     * UPDATE ITEM DETAILS
     */
    const updateItemDetails = async ({
                                         item,
                                         newName,
                                         newNote,
                                         newImageFile,
                                         shouldClearImage = false,
                                         groupId,
                                         typeId,
                                         storeType,
                                     }: {
        item: GroceryItem;
        newName: string;
        newNote?: string;
        newImageFile?: FilePayload;
        shouldClearImage?: boolean;
        groupId?: string;
        typeId: number;
        storeType?: StoreType;
    }) => {
        const targetListId = item.listId ?? currentListId;
        setIsLoading(true);
        try {
            await itemRepository.updateItemDetails({
                item,
                newName,
                newNote,
                newImageFile,
                shouldClearImage,
                groupId: groupId ?? 'default',
                typeId: typeId,
                storeType: storeType ?? item.storeType ?? 'grocery',
            });
            if (targetListId) {
                await loadItems(targetListId, groupId ?? 'default');
            }
        } catch (e: any) {
            setErrorMessage(`Update failed: ${e.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <ItemContext.Provider
            value={{
                currentItems,
                itemTypes: types,
                isLoading,
                errorMessage,
                currentListId,
                currentSort,
                isInverse,
                applySort,
                setOpenedList,
                setSort,
                loadItems,
                loadTypes,
                addItem,
                importIngredients,
                toggleStatus,
                removeItem,
                updateItemDetails,
                syncFromSocket,
            }}
        >
            {children}
        </ItemContext.Provider>
    );
};

export const useItems = () => {
    const context = useContext(ItemContext);
    if (!context) throw new Error('useItems must be used within an ItemProvider');
    return context;
};