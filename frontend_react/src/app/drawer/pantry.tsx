import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/themeContext';
import { useGroups } from '@/context/groupContext';
import { useMealPlan } from '@/context/mealPlanContext';
import { GroupMealPreferences, StoreType } from '@/types/models';

function extractPantryItems(preferences: GroupMealPreferences | null): string[] {
    const raw = (preferences as (GroupMealPreferences & { pantryItems?: unknown }) | null)?.pantryItems;
    if (!Array.isArray(raw)) return [];
    return Array.from(
        new Map(
            raw
                .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
                .map((x) => [x.trim().toLowerCase(), x.trim()])
        ).values()
    );
}

export default function PantryScreen() {
    const router = useRouter();
    const { groupId: paramGroupId, listId = '' } = useLocalSearchParams<{
        groupId?: string;
        listId?: string;
    }>();
    const { activeGroupId } = useGroups();
    const { colors } = useTheme();
    const { preferences, loadMealPlan, savePreferences, importIngredientsToList } = useMealPlan();

    const groupId = paramGroupId || activeGroupId || '';
    const [input, setInput] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (groupId && groupId !== 'default') {
            void loadMealPlan(groupId);
        }
    }, [groupId, loadMealPlan]);

    const pantryItems = useMemo(() => extractPantryItems(preferences), [preferences]);

    useEffect(() => {
        console.log('[PantryScreen]', { groupId, preferences, pantryItems });
    }, [groupId, preferences, pantryItems]);

    const sortedPantryItems = useMemo(
        () => [...pantryItems].sort((a, b) => a.localeCompare(b, 'fr-CA', { sensitivity: 'base' })),
        [pantryItems]
    );

    const persistPantryItems = async (nextItems: string[]) => {
        if (!groupId || !preferences) return;
        const normalized = Array.from(
            new Map(
                nextItems
                    .map((x) => x.trim())
                    .filter(Boolean)
                    .map((x) => [x.toLowerCase(), x])
            ).values()
        );

        setSaving(true);
        try {
            await savePreferences(groupId, {
                preferredStyles: preferences.preferredStyles ?? [],
                dislikes: preferences.dislikes ?? [],
                spiceLevel: preferences.spiceLevel ?? 'medium',
                pantryItems: normalized,
            } as any);
        } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Sauvegarde impossible.');
        } finally {
            setSaving(false);
        }
    };

    const addPantryItem = () => {
        const clean = input.trim();
        if (!clean || !preferences) return;
        setInput('');
        if (pantryItems.some((x) => x.toLowerCase() === clean.toLowerCase())) return;
        void persistPantryItems([...pantryItems, clean]);
    };

    const removePantryItem = (target: string) => {
        void persistPantryItems(pantryItems.filter((x) => x !== target));
    };

    const restockToList = async (name: string, storeType: StoreType) => {
        if (!groupId || !listId) {
            Alert.alert('Liste requise', 'Ouvrez depuis une liste pour ajouter.');
            return;
        }
        try {
            await importIngredientsToList(listId, groupId, [
                { name, qty: '1', unit: '', typeId: null, storeType },
            ]);
            Alert.alert('Ajouté', `${name} ajouté (${storeType === 'costco' ? 'Costco' : 'Épicerie'}).`);
        } catch (e: any) {
            Alert.alert('Erreur', e?.message || "Impossible d'ajouter à la liste.");
        }
    };

    return (
        <View style={[styles.container, { backgroundColor: colors.background }]}>
            <Stack.Screen
                options={{
                    title: `Garde-manger (${sortedPantryItems.length})`,
                    headerStyle: { backgroundColor: colors.primary },
                    headerTintColor: colors.text,
                    headerLeft: () => (
                        <Pressable onPress={() => router.back()} style={{ marginLeft: 12 }}>
                            <Ionicons name="arrow-back" size={24} color={colors.text} />
                        </Pressable>
                    ),
                }}
            />

            <ScrollView contentContainerStyle={styles.content}>
                <View style={styles.row}>
                    <TextInput
                        style={[
                            styles.input,
                            { color: colors.text, borderColor: colors.border, backgroundColor: colors.card },
                        ]}
                        placeholder="Ajouter un article (ex. Farine tout usage)..."
                        placeholderTextColor={colors.subtext}
                        value={input}
                        onChangeText={setInput}
                        onSubmitEditing={addPantryItem}
                    />
                    <Pressable
                        style={[styles.addBtn, { backgroundColor: colors.primary }]}
                        onPress={addPantryItem}
                        disabled={saving || !preferences}
                    >
                        <Ionicons name="add" size={22} color="#fff" />
                    </Pressable>
                </View>

                {sortedPantryItems.length === 0 ? (
                    <Text style={{ color: colors.subtext, fontSize: 13, marginTop: 8 }}>
                        Aucun article enregistré dans le garde-manger.
                    </Text>
                ) : (
                    sortedPantryItems.map((name) => (
                        <View
                            key={name}
                            style={[styles.itemCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                        >
                            <Text style={{ color: colors.text, flex: 1, fontWeight: '600' }}>{name}</Text>
                            <Pressable onPress={() => void restockToList(name, 'grocery')} style={styles.action}>
                                <Ionicons name="cart-outline" size={18} color={colors.primary} />
                            </Pressable>
                            <Pressable
                                disabled={saving || !preferences}
                                onPress={() => removePantryItem(name)}
                                style={styles.action}
                            >
                                <Ionicons name="trash-outline" size={18} color="#ef4444" />
                            </Pressable>
                        </View>
                    ))
                )}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    content: { padding: 14, gap: 10 },
    row: { flexDirection: 'row', gap: 8 },
    input: { flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
    addBtn: { width: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    itemCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
    },
    action: { padding: 4 },
});