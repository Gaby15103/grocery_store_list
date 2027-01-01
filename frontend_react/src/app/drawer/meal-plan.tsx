import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {AppState, RefreshControl} from 'react-native';
import {useFocusEffect} from 'expo-router';
import {
    ActivityIndicator,
    Alert,
    Linking,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    Text,
    TextInput,
    View,
} from 'react-native';
import {Stack, useLocalSearchParams, useRouter} from 'expo-router';
import {Ionicons} from '@expo/vector-icons';
import {useTheme} from '@/context/themeContext';
import {useGroups} from '@/context/groupContext';
import {useItems} from '@/context/itemContext';
import {useMealPlan} from '@/context/mealPlanContext';
import {MealPlanRecipe, RecipeIngredient, SpiceLevel, StoreType} from '@/types/models';
import {mealPlanApiClient} from '@/services/api/mealPlanApiClient';

type TabKey = 'plan' | 'config';
type SwapReasonKey = 'too_similar' | 'too_spicy' | 'too_long';

const DEFAULT_STYLE_CATALOG = [
    'Asiatique',
    'Mexicain',
    'Italien',
    'Méditerranéen',
    'Réconfortant',
    'Rapide (< 25 min)',
    'Végétarien',
    'Grill / BBQ',
];

const SPICE_OPTIONS: { value: SpiceLevel; label: string }[] = [
    {value: 'none', label: 'Aucun'},
    {value: 'mild', label: 'Doux'},
    {value: 'medium', label: 'Moyen'},
    {value: 'hot', label: 'Épicé'},
];

const SWAP_REASONS: { key: SwapReasonKey; label: string }[] = [
    {key: 'too_similar', label: 'Trop répétitif'},
    {key: 'too_spicy', label: 'Trop épicé'},
    {key: 'too_long', label: 'Trop long'},
];

const ingKey = (recipeId: string, idx: number, name: string) =>
    `${recipeId}:${idx}:${name.trim().toLowerCase()}`;

function RecipeLinkPreview({url, colors}: { url: string; colors: any }) {
    let host = url;
    let path = '';
    try {
        const parsed = new URL(url);
        host = parsed.hostname;
        path = parsed.pathname === '/' ? '' : parsed.pathname;
    } catch {
        // keep raw url if malformed
    }

    const isOwnRecipeSite = host.includes('gaby15103.org') || host.includes('recipe');

    return (
        <Pressable
            onPress={() => void Linking.openURL(url)}
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                padding: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.background,
                marginTop: 4,
            }}
        >
            <Ionicons
                name={isOwnRecipeSite ? 'book-outline' : 'link-outline'}
                size={15}
                color={colors.primary}
            />
            <View style={{flex: 1}}>
                <Text style={{color: colors.text, fontSize: 11, fontWeight: '700'}} numberOfLines={1}>
                    {isOwnRecipeSite ? 'Recette maison' : 'Lien de référence'} · {host}
                </Text>
                {path ? (
                    <Text style={{color: colors.subtext, fontSize: 10}} numberOfLines={1}>
                        {path}
                    </Text>
                ) : null}
            </View>
            <Ionicons name="open-outline" size={14} color={colors.subtext}/>
        </Pressable>
    );
}

export default function MealPlanScreen() {
    const router = useRouter();
    const {groupId: paramGroupId, listId = ''} = useLocalSearchParams<{
        groupId?: string;
        listId?: string;
    }>();
    const {activeGroupId} = useGroups();
    const {colors} = useTheme();

    const groupId = paramGroupId || activeGroupId || '';

    const {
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
    } = useMealPlan();
    const {currentItems, loadItems} = useItems();

    const [activeTab, setActiveTab] = useState<TabKey>('plan');
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [checkedKeys, setCheckedKeys] = useState<Record<string, boolean>>({});
    const [isImporting, setIsImporting] = useState(false);
    const [isSavingPrefs, setIsSavingPrefs] = useState(false);
    const [hasUnsavedPrefs, setHasUnsavedPrefs] = useState(false);

    // Preferences draft synced from backend `preferences`
    const [enabledStyles, setEnabledStyles] = useState<string[]>(DEFAULT_STYLE_CATALOG.slice(0, 4));
    const [customStyles, setCustomStyles] = useState<string[]>([]);
    const [newStyleInput, setNewStyleInput] = useState('');

    const [pantryList, setPantryList] = useState<string[]>([]);
    const [mustUseList, setMustUseList] = useState<string[]>([]);
    const [excludeList, setExcludeList] = useState<string[]>([]);
    const [pantryFilter, setPantryFilter] = useState('');
    const [pantryExpanded, setPantryExpanded] = useState(false);
    const [pantryInput, setPantryInput] = useState('');
    const [mustUseInput, setMustUseInput] = useState('');
    const [excludeInput, setExcludeInput] = useState('');
    const [spiceLevel, setSpiceLevel] = useState<SpiceLevel>('medium');
    const [mealCount, setMealCount] = useState(5);

    // Quick add ingredient inside a recipe
    const [quickIngName, setQuickIngName] = useState('');
    const [quickIngQty, setQuickIngQty] = useState('');
    const [quickIngStore, setQuickIngStore] = useState<StoreType>('grocery');

    // Guided swap modal
    const [swapTarget, setSwapTarget] = useState<MealPlanRecipe | null>(null);
    const [swapReason, setSwapReason] = useState<SwapReasonKey>('too_similar');
    const [swapNote, setSwapNote] = useState('');

    // Edit link & note modal
    const [editTarget, setEditTarget] = useState<MealPlanRecipe | null>(null);
    const [editTitle, setEditTitle] = useState('');
    const [editUrl, setEditUrl] = useState('');
    const [editNote, setEditNote] = useState('');

    const [isRefreshing, setIsRefreshing] = useState(false);
    const [historyModalOpen, setHistoryModalOpen] = useState(false);
    const [selectedHistoryWeek, setSelectedHistoryWeek] = useState<string | null>(null);
    const [restoringPlanId, setRestoringPlanId] = useState<string | null>(null);
    const [expandedHistoryPlanId, setExpandedHistoryPlanId] = useState<string | null>(null);
    const [exportingRecipeId, setExportingRecipeId] = useState<string | null>(null);

    const handleExportToRecipeApp = useCallback(
        async (recipe: MealPlanRecipe) => {
            if (!groupId) return;
            setExportingRecipeId(recipe.id);
            try {
                await mealPlanApiClient.exportRecipeToApp?.(groupId, {
                    title: recipe.title,
                    sourceUrl: recipe.sourceUrl ?? null,
                    calories: recipe.calories ?? null,
                    proteinG: recipe.proteinG ?? null,
                    spiceLevel: recipe.spiceLevel ?? null,
                    notes: recipe.notes ?? null,
                    steps: [],
                    ingredients: (recipe.ingredientsJson ?? []).map((ing) => ({
                        name: ing.name,
                        qty: ing.qty ?? '',
                        unit: ing.unit ?? '',
                        storeType: ing.storeType === 'costco' ? 'costco' : 'grocery',
                    })),
                });
                Alert.alert('Exporté', `"${recipe.title}" envoyé vers l'application de recettes.`);
            } catch (e: any) {
                Alert.alert('Erreur', e?.message || "Export impossible vers l'application de recettes.");
            } finally {
                setExportingRecipeId(null);
            }
        },
        [groupId]
    );

    const openHistoryModal = useCallback(() => {
        setHistoryModalOpen(true);
        if (groupId && groupId !== 'default') {
            void loadHistory(groupId);
        }
    }, [groupId, loadHistory]);

    const handleRestoreVersion = useCallback(
        async (planId: string) => {
            if (!groupId) return;
            setRestoringPlanId(planId);
            try {
                await restorePlanVersion(groupId, planId);
                setHistoryModalOpen(false);
                setCheckedKeys({});
                setActiveTab('plan');
            } catch (e: any) {
                Alert.alert('Erreur', e?.message || 'Restauration impossible.');
            } finally {
                setRestoringPlanId(null);
            }
        },
        [groupId, restorePlanVersion]
    );

    const refreshData = useCallback(async () => {
        if (!groupId || groupId === 'default') return;
        await loadMealPlan(groupId);
        if (listId) {
            await loadItems(listId, groupId);
        }
    }, [groupId, listId, loadMealPlan, loadItems]);

    useFocusEffect(
        useCallback(() => {
            void refreshData();
        }, [refreshData])
    );

    useEffect(() => {
        const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active') {
                void refreshData();
            }
        });
        return () => sub.remove();
    }, [refreshData]);

    const onPullRefresh = useCallback(async () => {
        setIsRefreshing(true);
        try {
            await refreshData();
        } finally {
            setIsRefreshing(false);
        }
    }, [refreshData]);

    useEffect(() => {
        if (!groupId || groupId === 'default') return;
        void loadMealPlan(groupId);
        if (listId) {
            void loadItems(listId, groupId);
        }
    }, [groupId, listId, loadMealPlan, loadItems]);

    useEffect(() => {
        if (!preferences) return;
        const prefsStyles = preferences.preferredStyles ?? [];
        setEnabledStyles(prefsStyles);
        setCustomStyles((prev) => {
            const extra = prefsStyles.filter((s) => !DEFAULT_STYLE_CATALOG.includes(s));
            return Array.from(new Set([...prev, ...extra]));
        });
        setExcludeList(preferences.dislikes ?? []);
        setSpiceLevel(preferences.spiceLevel ?? 'medium');
        const ext = preferences as unknown as {
            pantryItems?: string[];
            mustUseIngredients?: string[];
        };
        if (Array.isArray(ext.pantryItems)) setPantryList(ext.pantryItems);
        if (Array.isArray(ext.mustUseIngredients)) setMustUseList(ext.mustUseIngredients);
        setHasUnsavedPrefs(false);
    }, [preferences]);

    const allStyles = useMemo(
        () => Array.from(new Set([...DEFAULT_STYLE_CATALOG, ...customStyles])),
        [customStyles]
    );

    const filteredPantry = useMemo(() => {
        const q = pantryFilter.trim().toLowerCase();
        const base = q ? pantryList.filter((x) => x.toLowerCase().includes(q)) : pantryList;
        return pantryExpanded ? base : base.slice(0, 6);
    }, [pantryList, pantryFilter, pantryExpanded]);

    const pendingItemNames = useMemo(
        () =>
            new Set(
                currentItems
                    .filter((i) => i.status === 'pending')
                    .map((i) => i.name.trim().toLowerCase())
            ),
        [currentItems]
    );

    const missingIngredients = useMemo<RecipeIngredient[]>(() => {
        const recipes = currentPlan?.recipes ?? [];
        const result: RecipeIngredient[] = [];
        const seen = new Set<string>();

        recipes.forEach((recipe) => {
            (recipe.ingredientsJson ?? []).forEach((ing, idx) => {
                const key = ingKey(recipe.id, idx, ing.name);
                const norm = ing.name.trim().toLowerCase();
                if (!checkedKeys[key] && !pendingItemNames.has(norm) && !seen.has(norm)) {
                    seen.add(norm);
                    result.push({
                        ...ing,
                        storeType: ing.storeType === 'costco' ? 'costco' : 'grocery',
                    });
                }
            });
        });

        return result;
    }, [currentPlan, checkedKeys, pendingItemNames]);

    const counts = useMemo(() => {
        let grocery = 0;
        let costco = 0;
        missingIngredients.forEach((ing) => {
            if (ing.storeType === 'costco') costco += 1;
            else grocery += 1;
        });
        return {grocery, costco, total: grocery + costco};
    }, [missingIngredients]);

    const addChip = (
        raw: string,
        setter: React.Dispatch<React.SetStateAction<string[]>>,
        clear: React.Dispatch<React.SetStateAction<string>>
    ) => {
        const val = raw.trim();
        if (!val) return;
        setter((prev) => (prev.some((x) => x.toLowerCase() === val.toLowerCase()) ? prev : [...prev, val]));
        setHasUnsavedPrefs(true);
        clear('');
    };

    const toggleStyle = (label: string) => {
        setEnabledStyles((prev) =>
            prev.includes(label) ? prev.filter((s) => s !== label) : [...prev, label]
        );
        setHasUnsavedPrefs(true);
    };

    const addCustomStyle = () => {
        const label = newStyleInput.trim();
        if (!label) return;
        setCustomStyles((prev) => (prev.includes(label) ? prev : [...prev, label]));
        setEnabledStyles((prev) => (prev.includes(label) ? prev : [...prev, label]));
        setHasUnsavedPrefs(true);
        setNewStyleInput('');
    };

    const handleSavePreferences = async () => {
        if (!groupId || isSavingPrefs) return;
        setIsSavingPrefs(true);
        try {
            await savePreferences(groupId, {
                preferredStyles: enabledStyles,
                dislikes: excludeList,
                spiceLevel,
                pantryItems: pantryList,
                mustUseIngredients: mustUseList,
            } as any);
            setHasUnsavedPrefs(false);
            Alert.alert('Sauvegardé', 'Préférences enregistrées (aucune génération lancée).');
        } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Impossible de sauvegarder les préférences.');
        } finally {
            setIsSavingPrefs(false);
        }
    };

    const handleGeneratePlan = async () => {
        if (!groupId || isGenerating || activeJobId || isSavingPrefs) return;
        try {
            if (hasUnsavedPrefs) {
                setIsSavingPrefs(true);
                await savePreferences(groupId, {
                    preferredStyles: enabledStyles,
                    dislikes: excludeList,
                    spiceLevel,
                    pantryItems: pantryList,
                    mustUseIngredients: mustUseList,
                } as any);
                setHasUnsavedPrefs(false);
                setIsSavingPrefs(false);
            }
            await generateWeeklyPlan(groupId, {
                count: mealCount,
                includedIngredients: mustUseList,
            });
            setCheckedKeys({});
            setActiveTab('plan');
        } catch (e: any) {
            setIsSavingPrefs(false);
            Alert.alert('Erreur', e?.message || 'Impossible de générer le plan.');
        }
    };

    const openSwapModal = (recipe: MealPlanRecipe) => {
        if (recipe.isLocked) {
            Alert.alert('Recette verrouillée', 'Déverrouillez la recette avant de la remplacer.');
            return;
        }
        setSwapTarget(recipe);
        setSwapReason('too_similar');
        setSwapNote('');
    };

    const handleSwapConfirm = async () => {
        if (!swapTarget || !groupId) return;
        const reason = [SWAP_REASONS.find((r) => r.key === swapReason)?.label, swapNote.trim()]
            .filter(Boolean)
            .join(' — ');
        try {
            await swapSingleRecipe(groupId, swapTarget.id, reason);
            setSwapTarget(null);
            setSwapNote('');
        } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Swap impossible.');
        }
    };

    const openEditMetaModal = (recipe: MealPlanRecipe) => {
        setEditTarget(recipe);
        setEditTitle(recipe.title);
        setEditUrl(recipe.sourceUrl ?? '');
        setEditNote(recipe.notes ?? '');
    };

    const saveRecipeMeta = async () => {
        if (!editTarget || !groupId) return;
        try {
            await updateRecipeMeta(groupId, editTarget.id, {
                title: editTitle.trim() || editTarget.title,
                sourceUrl: editUrl.trim() || null,
                notes: editNote.trim() || null,
            });
            setEditTarget(null);
        } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Sauvegarde impossible.');
        }
    };

    const toggleLock = async (recipe: MealPlanRecipe) => {
        if (!groupId) return;
        try {
            await updateRecipeMeta(groupId, recipe.id, {isLocked: !recipe.isLocked});
        } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Verrouillage impossible.');
        }
    };

    const addRecipeIngredient = useCallback(
        async (recipe: MealPlanRecipe) => {
            const name = quickIngName.trim();
            if (!name || !groupId) return;
            const nextIngredients: RecipeIngredient[] = [
                ...(recipe.ingredientsJson ?? []),
                {
                    name,
                    qty: quickIngQty.trim() || '1',
                    unit: '',
                    typeId: null,
                    storeType: quickIngStore,
                },
            ];
            try {
                await updateRecipeMeta(groupId, recipe.id, {ingredientsJson: nextIngredients} as any);
                setQuickIngName('');
                setQuickIngQty('');
            } catch (e: any) {
                Alert.alert('Erreur', e?.message || 'Ajout impossible.');
            }
        },
        [groupId, quickIngName, quickIngQty, quickIngStore, updateRecipeMeta]
    );

    const handleImportMissing = async () => {
        if (!groupId || !listId) {
            Alert.alert('Liste requise', 'Ouvrez le plan depuis une liste pour importer.');
            return;
        }
        if (!missingIngredients.length) return;
        setIsImporting(true);
        try {
            await importIngredientsToList(listId, groupId, missingIngredients);
            await loadItems(listId, groupId);
            Alert.alert('Importé', `${missingIngredients.length} article(s) ajouté(s).`);
        } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Import impossible.');
        } finally {
            setIsImporting(false);
        }
    };

    const recipes = currentPlan?.recipes ?? [];
    const isBusyGen = isGenerating || !!activeJobId;

    return (
        <View style={[styles.container, {backgroundColor: colors.background}]}>
            <Stack.Screen
                options={{
                    title: 'Plan de repas',
                    headerStyle: {backgroundColor: colors.primary},
                    headerTintColor: colors.text,
                    headerLeft: () => (
                        <Pressable onPress={() => router.back()} style={styles.headerBtn}>
                            <Ionicons name="arrow-back" size={24} color={colors.text}/>
                        </Pressable>
                    ),
                    headerRight: () => (
                        <Pressable onPress={openHistoryModal} style={styles.headerBtn}>
                            <Ionicons name="time-outline" size={22} color={colors.text}/>
                        </Pressable>
                    ),
                }}
            />

            <View style={[styles.tabBar, {backgroundColor: colors.card, borderBottomColor: colors.border}]}>
                <Pressable
                    onPress={() => setActiveTab('plan')}
                    style={[styles.tabItem, activeTab === 'plan' && {
                        borderBottomColor: colors.primary,
                        borderBottomWidth: 2,
                    }]}
                >
                    <Ionicons
                        name="calendar-outline"
                        size={18}
                        color={activeTab === 'plan' ? colors.primary : colors.subtext}
                    />
                    <Text style={[styles.tabText, {color: activeTab === 'plan' ? colors.primary : colors.subtext}]}>
                        Semaine ({recipes.length})
                    </Text>
                </Pressable>
                <Pressable
                    onPress={() => setActiveTab('config')}
                    style={[styles.tabItem, activeTab === 'config' && {
                        borderBottomColor: colors.primary,
                        borderBottomWidth: 2,
                    }]}
                >
                    <Ionicons
                        name="options-outline"
                        size={18}
                        color={activeTab === 'config' ? colors.primary : colors.subtext}
                    />
                    <Text style={[styles.tabText, {color: activeTab === 'config' ? colors.primary : colors.subtext}]}>
                        Préférences ({enabledStyles.length}){hasUnsavedPrefs ? ' •' : ''}
                    </Text>
                </Pressable>
            </View>

            {errorMessage ? (
                <View style={[styles.errorBanner, {backgroundColor: 'rgba(239,68,68,0.12)', borderColor: '#ef4444'}]}>
                    <Text style={{color: '#ef4444', fontSize: 12, fontWeight: '600'}}>{errorMessage}</Text>
                </View>
            ) : null}

            {isBusyGen ? (
                <View style={[styles.jobBanner, {backgroundColor: `${colors.primary}14`, borderColor: colors.primary}]}>
                    <ActivityIndicator size="small" color={colors.primary}/>
                    <Text style={[styles.jobBannerText, {color: colors.text}]}>
                        {jobStatusText || 'Génération en cours…'}
                    </Text>
                </View>
            ) : null}

            <ScrollView
                contentContainerStyle={styles.scrollContent}
                refreshControl={
                    <RefreshControl
                        refreshing={isRefreshing}
                        onRefresh={() => void onPullRefresh()}
                        tintColor={colors.primary}
                    />
                }
            >
                {activeTab === 'plan' ? (
                    isLoading && !currentPlan ? (
                        <ActivityIndicator size="large" color={colors.primary} style={{marginTop: 32}}/>
                    ) : !recipes.length ? (
                        <View style={[styles.sectionCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                            <Text style={[styles.sectionTitle, {color: colors.text}]}>Aucun plan actif</Text>
                            <Text style={[styles.noteText, {color: colors.subtext}]}>
                                Configurez vos styles dans Préférences, sauvegardez, puis générez le plan.
                            </Text>
                        </View>
                    ) : (
                        recipes.map((recipe, rIdx) => {
                            const expanded = expandedId === recipe.id;
                            const ingredients = recipe.ingredientsJson ?? [];
                            const isSwapping = swappingRecipeId === recipe.id;
                            return (
                                <View
                                    key={recipe.id}
                                    style={[styles.card, {backgroundColor: colors.card, borderColor: colors.border}]}
                                >
                                    <View style={styles.cardHeader}>
                                        <Pressable
                                            style={{flex: 1}}
                                            onPress={() => setExpandedId(expanded ? null : recipe.id)}
                                        >
                                            <View style={styles.cardMetaRow}>
                                                <Text style={[styles.dayBadge, {color: colors.primary}]}>
                                                    Jour {rIdx + 1}
                                                </Text>
                                                {(recipe as any).style ? (
                                                    <Text style={[styles.stylePill, {
                                                        backgroundColor: `${colors.primary}20`,
                                                        color: colors.primary,
                                                    }]}>
                                                        {(recipe as any).style}
                                                    </Text>
                                                ) : null}
                                            </View>
                                            <Text style={[styles.cardTitle, {color: colors.text}]}>{recipe.title}</Text>
                                            <Text style={[styles.cardSub, {color: colors.subtext}]}>
                                                {[
                                                    recipe.calories != null ? `${recipe.calories} kcal` : null,
                                                    recipe.proteinG != null ? `${recipe.proteinG}g prot.` : null,
                                                    recipe.spiceLevel ? `épices: ${recipe.spiceLevel}` : null,
                                                ].filter(Boolean).join(' · ')}
                                            </Text>
                                            {recipe.notes ? (
                                                <Text style={[styles.noteText, {color: colors.subtext}]}>
                                                    Note : {recipe.notes}
                                                </Text>
                                            ) : null}
                                        </Pressable>

                                        <View style={styles.cardActions}>
                                            <Pressable onPress={() => void toggleLock(recipe)} style={styles.iconBtn}>
                                                <Ionicons
                                                    name={recipe.isLocked ? 'lock-closed' : 'lock-open-outline'}
                                                    size={20}
                                                    color={recipe.isLocked ? colors.primary : colors.subtext}
                                                />
                                            </Pressable>
                                            <Pressable
                                                onPress={() => openSwapModal(recipe)}
                                                disabled={isSwapping || !!recipe.isLocked}
                                                style={[
                                                    styles.swapChipBtn,
                                                    {borderColor: colors.border},
                                                    (isSwapping || recipe.isLocked) && styles.disabled,
                                                ]}
                                            >
                                                {isSwapping ? (
                                                    <ActivityIndicator size="small" color={colors.primary}/>
                                                ) : (
                                                    <>
                                                        <Ionicons name="swap-horizontal" size={15} color={colors.primary}/>
                                                        <Text style={{color: colors.primary, fontSize: 11, fontWeight: '700'}}>
                                                            Swap
                                                        </Text>
                                                    </>
                                                )}
                                            </Pressable>
                                            <Pressable onPress={() => openEditMetaModal(recipe)} style={styles.iconBtn}>
                                                <Ionicons name="create-outline" size={20} color={colors.text}/>
                                            </Pressable>
                                        </View>
                                    </View>

                                    {expanded && (
                                        <View style={[styles.tableWrap, {borderTopColor: colors.border}]}>
                                            {ingredients.map((ing, idx) => {
                                                const key = ingKey(recipe.id, idx, ing.name);
                                                const isChecked =
                                                    !!checkedKeys[key] || pendingItemNames.has(ing.name.trim().toLowerCase());
                                                return (
                                                    <View
                                                        key={key}
                                                        style={[styles.tableRow, {borderBottomColor: colors.border}]}
                                                    >
                                                        <Pressable
                                                            style={styles.tdName}
                                                            onPress={() => setCheckedKeys((p) => ({
                                                                ...p,
                                                                [key]: !p[key],
                                                            }))}
                                                        >
                                                            <Ionicons
                                                                name={isChecked ? 'checkbox' : 'square-outline'}
                                                                size={18}
                                                                color={isChecked ? colors.primary : colors.subtext}
                                                            />
                                                            <Text
                                                                style={[
                                                                    styles.tdText,
                                                                    {color: isChecked ? colors.subtext : colors.text},
                                                                    isChecked && styles.strike,
                                                                ]}
                                                            >
                                                                {ing.name}{' '}
                                                                {[ing.qty, ing.unit].filter(Boolean).join(' ')
                                                                    ? `(${[ing.qty, ing.unit].filter(Boolean).join(' ')})`
                                                                    : ''}
                                                            </Text>
                                                        </Pressable>
                                                        <Pressable
                                                            onPress={() => {
                                                                if (!listId || !groupId) return;
                                                                void importIngredientsToList(listId, groupId, [ing]).then(() =>
                                                                    loadItems(listId, groupId)
                                                                );
                                                            }}
                                                            style={styles.rowActionBtn}
                                                        >
                                                            <Ionicons name="add-circle-outline" size={18} color={colors.primary}/>
                                                        </Pressable>
                                                    </View>
                                                );
                                            })}

                                            <View style={styles.inlineInputRow}>
                                                <TextInput
                                                    style={[styles.input, {
                                                        color: colors.text,
                                                        borderColor: colors.border,
                                                        backgroundColor: colors.inputBg ?? colors.background,
                                                    }]}
                                                    placeholder="Ajouter ingrédient..."
                                                    placeholderTextColor={colors.subtext}
                                                    value={quickIngName}
                                                    onChangeText={setQuickIngName}
                                                />
                                                <TextInput
                                                    style={[styles.qtyInput, {
                                                        color: colors.text,
                                                        borderColor: colors.border,
                                                        backgroundColor: colors.inputBg ?? colors.background,
                                                    }]}
                                                    placeholder="Qté"
                                                    placeholderTextColor={colors.subtext}
                                                    value={quickIngQty}
                                                    onChangeText={setQuickIngQty}
                                                />
                                                <Pressable
                                                    onPress={() => setQuickIngStore((s) => (s === 'costco' ? 'grocery' : 'costco'))}
                                                    style={[styles.storeToggleMini, {borderColor: colors.border}]}
                                                >
                                                    <Text style={{color: colors.text, fontSize: 11, fontWeight: '700'}}>
                                                        {quickIngStore === 'costco' ? 'Costco' : 'Épic.'}
                                                    </Text>
                                                </Pressable>
                                                <Pressable
                                                    style={[styles.addBtn, {backgroundColor: colors.primary}]}
                                                    onPress={() => void addRecipeIngredient(recipe)}
                                                >
                                                    <Ionicons name="add" size={20} color="#fff"/>
                                                </Pressable>
                                            </View>

                                            {recipe.sourceUrl ? (
                                                <RecipeLinkPreview url={recipe.sourceUrl} colors={colors}/>
                                            ) : null}
                                        </View>
                                    )}
                                </View>
                            );
                        })
                    )
                ) : (
                    <>
                        <View style={[styles.sectionCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                            <Text style={[styles.sectionTitle, {color: colors.text}]}>Styles de la semaine</Text>
                            {allStyles.map((label) => (
                                <View key={label} style={[styles.prefRow, {borderBottomColor: colors.border}]}>
                                    <Text style={[styles.prefLabel, {color: colors.text}]}>{label}</Text>
                                    <Switch
                                        value={enabledStyles.includes(label)}
                                        onValueChange={() => toggleStyle(label)}
                                        trackColor={{false: colors.border, true: colors.primary}}
                                    />
                                </View>
                            ))}
                            <View style={[styles.inlineInputRow, {marginTop: 10}]}>
                                <TextInput
                                    style={[styles.input, {
                                        color: colors.text,
                                        borderColor: colors.border,
                                        backgroundColor: colors.inputBg ?? colors.background,
                                    }]}
                                    placeholder="Ajouter un style..."
                                    placeholderTextColor={colors.subtext}
                                    value={newStyleInput}
                                    onChangeText={setNewStyleInput}
                                    onSubmitEditing={addCustomStyle}
                                />
                                <Pressable style={[styles.addBtn, {backgroundColor: colors.primary}]} onPress={addCustomStyle}>
                                    <Ionicons name="add" size={20} color="#fff"/>
                                </Pressable>
                            </View>
                        </View>

                        <View style={[styles.sectionCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                            <View style={styles.rowBetween}>
                                <Text style={[styles.sectionTitle, {color: colors.text}]}>
                                    Garde-manger ({pantryList.length})
                                </Text>
                                <Pressable onPress={() => setPantryExpanded((e) => !e)}>
                                    <Text style={{color: colors.primary, fontSize: 12, fontWeight: '600'}}>
                                        {pantryExpanded ? 'Réduire' : 'Tout voir'}
                                    </Text>
                                </Pressable>
                            </View>
                            <TextInput
                                style={[styles.input, {
                                    marginTop: 8,
                                    color: colors.text,
                                    borderColor: colors.border,
                                    backgroundColor: colors.inputBg ?? colors.background,
                                }]}
                                placeholder="Filtrer..."
                                placeholderTextColor={colors.subtext}
                                value={pantryFilter}
                                onChangeText={setPantryFilter}
                            />
                            <View style={styles.chipRow}>
                                {filteredPantry.map((item) => (
                                    <Pressable
                                        key={item}
                                        style={[styles.chip, {borderColor: colors.border}]}
                                        onPress={() => {
                                            setPantryList((p) => p.filter((x) => x !== item));
                                            setHasUnsavedPrefs(true);
                                        }}
                                    >
                                        <Text style={{color: colors.text, fontSize: 12}}>{item}</Text>
                                        <Ionicons name="close" size={13} color={colors.subtext}/>
                                    </Pressable>
                                ))}
                            </View>
                            <View style={styles.inlineInputRow}>
                                <TextInput
                                    style={[styles.input, {
                                        color: colors.text,
                                        borderColor: colors.border,
                                        backgroundColor: colors.inputBg ?? colors.background,
                                    }]}
                                    placeholder="Déjà à la maison..."
                                    placeholderTextColor={colors.subtext}
                                    value={pantryInput}
                                    onChangeText={setPantryInput}
                                />
                                <Pressable
                                    style={[styles.addBtn, {backgroundColor: colors.primary}]}
                                    onPress={() => addChip(pantryInput, setPantryList, setPantryInput)}
                                >
                                    <Ionicons name="add" size={20} color="#fff"/>
                                </Pressable>
                            </View>
                        </View>

                        <View style={[styles.sectionCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                            <Text style={[styles.sectionTitle, {color: colors.text}]}>À utiliser cette semaine</Text>
                            <View style={styles.chipRow}>
                                {mustUseList.map((item) => (
                                    <Pressable
                                        key={item}
                                        style={[styles.chip, {borderColor: colors.primary}]}
                                        onPress={() => {
                                            setMustUseList((p) => p.filter((x) => x !== item));
                                            setHasUnsavedPrefs(true);
                                        }}
                                    >
                                        <Text style={{color: colors.primary, fontSize: 12}}>{item}</Text>
                                        <Ionicons name="close" size={13} color={colors.primary}/>
                                    </Pressable>
                                ))}
                            </View>
                            <View style={styles.inlineInputRow}>
                                <TextInput
                                    style={[styles.input, {
                                        color: colors.text,
                                        borderColor: colors.border,
                                        backgroundColor: colors.inputBg ?? colors.background,
                                    }]}
                                    placeholder="Ingrédient prioritaire..."
                                    placeholderTextColor={colors.subtext}
                                    value={mustUseInput}
                                    onChangeText={setMustUseInput}
                                />
                                <Pressable
                                    style={[styles.addBtn, {backgroundColor: colors.primary}]}
                                    onPress={() => addChip(mustUseInput, setMustUseList, setMustUseInput)}
                                >
                                    <Ionicons name="add" size={20} color="#fff"/>
                                </Pressable>
                            </View>

                            <Text style={[styles.sectionTitle, {color: colors.text, marginTop: 14}]}>
                                Exclusions strictes
                            </Text>
                            <View style={styles.chipRow}>
                                {excludeList.map((item) => (
                                    <Pressable
                                        key={item}
                                        style={[styles.chip, {borderColor: '#ef4444'}]}
                                        onPress={() => {
                                            setExcludeList((p) => p.filter((x) => x !== item));
                                            setHasUnsavedPrefs(true);
                                        }}
                                    >
                                        <Text style={{color: '#ef4444', fontSize: 12}}>{item}</Text>
                                        <Ionicons name="close" size={13} color="#ef4444"/>
                                    </Pressable>
                                ))}
                            </View>
                            <View style={styles.inlineInputRow}>
                                <TextInput
                                    style={[styles.input, {
                                        color: colors.text,
                                        borderColor: colors.border,
                                        backgroundColor: colors.inputBg ?? colors.background,
                                    }]}
                                    placeholder="Exclure un aliment..."
                                    placeholderTextColor={colors.subtext}
                                    value={excludeInput}
                                    onChangeText={setExcludeInput}
                                />
                                <Pressable
                                    style={[styles.addBtn, {backgroundColor: '#ef4444'}]}
                                    onPress={() => addChip(excludeInput, setExcludeList, setExcludeInput)}
                                >
                                    <Ionicons name="add" size={20} color="#fff"/>
                                </Pressable>
                            </View>
                        </View>

                        <View style={[styles.sectionCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                            <Text style={[styles.sectionTitle, {color: colors.text}]}>Épices & volume</Text>
                            <View style={styles.segmentRow}>
                                {SPICE_OPTIONS.map((opt) => {
                                    const active = spiceLevel === opt.value;
                                    return (
                                        <Pressable
                                            key={opt.value}
                                            onPress={() => {
                                                setSpiceLevel(opt.value);
                                                setHasUnsavedPrefs(true);
                                            }}
                                            style={[styles.segmentBtn, {
                                                borderColor: active ? colors.primary : colors.border,
                                                backgroundColor: active ? colors.primary : 'transparent',
                                            }]}
                                        >
                                            <Text style={{
                                                color: active ? '#fff' : colors.text,
                                                fontSize: 12,
                                                fontWeight: '600',
                                            }}>{opt.label}</Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                            <View style={styles.rowBetween}>
                                <Text style={[styles.prefLabel, {color: colors.text}]}>
                                    Repas / semaine : {mealCount}
                                </Text>
                                <View style={styles.rowGap}>
                                    <Pressable onPress={() => setMealCount((c) => Math.max(1, c - 1))} style={styles.iconBtn}>
                                        <Ionicons name="remove-circle-outline" size={24} color={colors.text}/>
                                    </Pressable>
                                    <Pressable onPress={() => setMealCount((c) => Math.min(7, c + 1))} style={styles.iconBtn}>
                                        <Ionicons name="add-circle-outline" size={24} color={colors.text}/>
                                    </Pressable>
                                </View>
                            </View>
                        </View>
                    </>
                )}
            </ScrollView>

            <View style={[styles.bottomBar, {backgroundColor: colors.card, borderTopColor: colors.border}]}>
                {activeTab === 'plan' ? (
                    <Pressable
                        style={[styles.ctaBtn, {backgroundColor: colors.primary}, isImporting && styles.disabled]}
                        disabled={isImporting || !counts.total}
                        onPress={() => void handleImportMissing()}
                    >
                        <Ionicons name="cart-outline" size={18} color="#fff"/>
                        <Text style={styles.ctaText}>
                            {isImporting
                                ? 'Importation...'
                                : `Importer ${counts.total} manquants (${counts.grocery} épicerie · ${counts.costco} Costco)`}
                        </Text>
                    </Pressable>
                ) : (
                    <View style={styles.dualBarRow}>
                        <Pressable
                            style={[
                                styles.secondaryCtaBtn,
                                {borderColor: colors.primary},
                                (isSavingPrefs || isBusyGen) && styles.disabled,
                            ]}
                            disabled={isSavingPrefs || isBusyGen}
                            onPress={() => void handleSavePreferences()}
                        >
                            {isSavingPrefs ? (
                                <ActivityIndicator size="small" color={colors.primary}/>
                            ) : (
                                <Ionicons name="save-outline" size={18} color={colors.primary}/>
                            )}
                            <Text style={[styles.secondaryCtaText, {color: colors.primary}]}>
                                {isSavingPrefs ? 'Sauvegarde...' : 'Sauvegarder'}
                            </Text>
                        </Pressable>

                        <Pressable
                            style={[
                                styles.ctaBtn,
                                {flex: 1.35, backgroundColor: colors.primary},
                                (isSavingPrefs || isBusyGen) && styles.disabled,
                            ]}
                            disabled={isSavingPrefs || isBusyGen}
                            onPress={() => void handleGeneratePlan()}
                        >
                            <Ionicons name="sparkles-outline" size={18} color="#fff"/>
                            <Text style={styles.ctaText}>
                                {isBusyGen ? (jobStatusText || 'Génération...') : 'Générer'}
                            </Text>
                        </Pressable>
                    </View>
                )}
            </View>

            {/* Guided Swap Modal */}
            <Modal visible={!!swapTarget} transparent animationType="fade" onRequestClose={() => setSwapTarget(null)}>
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                        <Text style={[styles.sectionTitle, {color: colors.text}]}>Swap : {swapTarget?.title}</Text>
                        <View style={styles.chipRow}>
                            {SWAP_REASONS.map((r) => (
                                <Pressable
                                    key={r.key}
                                    onPress={() => setSwapReason(r.key)}
                                    style={[styles.chip, {
                                        borderColor: swapReason === r.key ? colors.primary : colors.border,
                                        backgroundColor: swapReason === r.key ? `${colors.primary}20` : 'transparent',
                                    }]}
                                >
                                    <Text style={{
                                        color: swapReason === r.key ? colors.primary : colors.text,
                                        fontSize: 12,
                                    }}>{r.label}</Text>
                                </Pressable>
                            ))}
                        </View>
                        <TextInput
                            style={[styles.input, {
                                marginBottom: 12,
                                color: colors.text,
                                borderColor: colors.border,
                                backgroundColor: colors.inputBg ?? colors.background,
                            }]}
                            placeholder="Précision courte (optionnel)..."
                            placeholderTextColor={colors.subtext}
                            value={swapNote}
                            onChangeText={setSwapNote}
                        />
                        <View style={styles.modalActions}>
                            <Pressable onPress={() => setSwapTarget(null)} style={[styles.cancelBtn, {borderColor: colors.border}]}>
                                <Text style={{color: colors.text, fontWeight: '600'}}>Annuler</Text>
                            </Pressable>
                            <Pressable onPress={() => void handleSwapConfirm()} style={[styles.applyBtn, {backgroundColor: colors.primary}]}>
                                <Text style={{color: '#fff', fontWeight: '700'}}>Remplacer</Text>
                            </Pressable>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* Edit Recipe Metadata Modal */}
            <Modal visible={!!editTarget} transparent animationType="fade" onRequestClose={() => setEditTarget(null)}>
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                        <View style={styles.editModalHeader}>
                            <View>
                                <Text style={[styles.sectionTitle, {color: colors.text}]}>Modifier la recette</Text>
                                <Text style={[styles.editModalSub, {color: colors.subtext}]}>
                                    Ajustement manuel (sans appel)
                                </Text>
                            </View>
                            <Pressable onPress={() => setEditTarget(null)} hitSlop={8}>
                                <Ionicons name="close" size={22} color={colors.subtext}/>
                            </Pressable>
                        </View>

                        <View style={styles.fieldGroup}>
                            <Text style={[styles.fieldLabel, {color: colors.text}]}>Titre</Text>
                            <TextInput
                                style={[styles.input, {
                                    color: colors.text,
                                    borderColor: colors.border,
                                    backgroundColor: colors.inputBg ?? colors.background,
                                }]}
                                value={editTitle}
                                onChangeText={setEditTitle}
                            />
                        </View>

                        <View style={styles.fieldGroup}>
                            <View style={styles.labelRow}>
                                <Text style={[styles.fieldLabel, {color: colors.text}]}>Lien de la recette</Text>
                                {editUrl.trim().length > 0 && (
                                    <Pressable onPress={() => setEditUrl('')} hitSlop={6}>
                                        <Text style={{color: colors.primary, fontSize: 12, fontWeight: '600'}}>Effacer</Text>
                                    </Pressable>
                                )}
                            </View>
                            <TextInput
                                style={[styles.input, {
                                    color: colors.text,
                                    borderColor: colors.border,
                                    backgroundColor: colors.inputBg ?? colors.background,
                                }]}
                                placeholder="https://recipes.gaby15103.org/..."
                                placeholderTextColor={colors.subtext}
                                autoCapitalize="none"
                                keyboardType="url"
                                value={editUrl}
                                onChangeText={setEditUrl}
                            />
                        </View>

                        <View style={styles.fieldGroup}>
                            <Text style={[styles.fieldLabel, {color: colors.text}]}>Notes</Text>
                            <TextInput
                                style={[styles.input, styles.noteInput, {
                                    color: colors.text,
                                    borderColor: colors.border,
                                    backgroundColor: colors.inputBg ?? colors.background,
                                }]}
                                placeholder="Substitutions, cuisson, remarques..."
                                placeholderTextColor={colors.subtext}
                                multiline
                                numberOfLines={4}
                                textAlignVertical="top"
                                value={editNote}
                                onChangeText={setEditNote}
                            />
                        </View>

                        <View style={styles.modalActions}>
                            <Pressable onPress={() => setEditTarget(null)} style={[styles.cancelBtn, {borderColor: colors.border}]}>
                                <Text style={{color: colors.text, fontWeight: '600'}}>Annuler</Text>
                            </Pressable>
                            <Pressable onPress={() => void saveRecipeMeta()} style={[styles.applyBtn, {backgroundColor: colors.primary}]}>
                                <Text style={{color: '#fff', fontWeight: '700'}}>Enregistrer</Text>
                            </Pressable>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* History Modal */}
            <Modal
                visible={historyModalOpen}
                transparent
                animationType="fade"
                onRequestClose={() => setHistoryModalOpen(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalCard, {backgroundColor: colors.card, borderColor: colors.border, maxHeight: '82%'}]}>
                        <View style={styles.editModalHeader}>
                            <View>
                                <Text style={[styles.sectionTitle, {color: colors.text}]}>Historique des plans</Text>
                                <Text style={[styles.editModalSub, {color: colors.subtext}]}>
                                    Par semaine et heure · aperçu compact des recettes
                                </Text>
                            </View>
                            <Pressable onPress={() => setHistoryModalOpen(false)} hitSlop={8}>
                                <Ionicons name="close" size={22} color={colors.subtext}/>
                            </Pressable>
                        </View>

                        {isLoadingHistory ? (
                            <ActivityIndicator size="small" color={colors.primary} style={{marginVertical: 24}}/>
                        ) : !history.length ? (
                            <Text style={[styles.noteText, {color: colors.subtext, marginVertical: 12}]}>
                                Aucun historique disponible.
                            </Text>
                        ) : (
                            <ScrollView style={{flexGrow: 0}}>
                                {history.map((week) => {
                                    const activeWeek = selectedHistoryWeek ?? history[0]?.weekStart;
                                    const isWeekOpen = activeWeek === week.weekStart;
                                    return (
                                        <View key={week.weekStart} style={{marginBottom: 10}}>
                                            <Pressable
                                                onPress={() => setSelectedHistoryWeek(isWeekOpen ? null : week.weekStart)}
                                                style={[styles.prefRow, {borderBottomColor: colors.border, paddingVertical: 10}]}
                                            >
                                                <Text style={[styles.cardTitle, {color: colors.text}]}>
                                                    Semaine du {week.weekStart} ({week.versions.length})
                                                </Text>
                                                <Ionicons
                                                    name={isWeekOpen ? 'chevron-up' : 'chevron-down'}
                                                    size={18}
                                                    color={colors.subtext}
                                                />
                                            </Pressable>

                                            {isWeekOpen && week.versions.map((ver) => {
                                                const isExpandedPlan = expandedHistoryPlanId === ver.id;
                                                const timeStr = new Date(ver.createdAt).toLocaleTimeString('fr-CA', {
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                });
                                                const isActive = ver.status === 'active';

                                                return (
                                                    <View
                                                        key={ver.id}
                                                        style={{
                                                            borderBottomWidth: StyleSheet.hairlineWidth,
                                                            borderBottomColor: colors.border,
                                                            paddingVertical: 8,
                                                            gap: 6,
                                                        }}
                                                    >
                                                        <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
                                                            <Pressable
                                                                style={{flex: 1}}
                                                                onPress={() => setExpandedHistoryPlanId(isExpandedPlan ? null : ver.id)}
                                                            >
                                                                <Text style={{color: colors.text, fontSize: 13, fontWeight: '600'}}>
                                                                    {timeStr} · {ver.recipesCount} recette(s)
                                                                </Text>
                                                                <Text style={{color: isActive ? colors.primary : colors.subtext, fontSize: 11, fontWeight: '600'}}>
                                                                    {isActive ? 'Plan actif' : 'Archivé'} · {isExpandedPlan ? 'Masquer' : 'Voir recettes'}
                                                                </Text>
                                                            </Pressable>

                                                            {!isActive && (
                                                                <Pressable
                                                                    disabled={restoringPlanId === ver.id}
                                                                    onPress={() => void handleRestoreVersion(ver.id)}
                                                                    style={[styles.cancelBtn, {borderColor: colors.primary, paddingVertical: 6, paddingHorizontal: 12}]}
                                                                >
                                                                    {restoringPlanId === ver.id ? (
                                                                        <ActivityIndicator size="small" color={colors.primary}/>
                                                                    ) : (
                                                                        <Text style={{color: colors.primary, fontSize: 12, fontWeight: '700'}}>
                                                                            Restaurer
                                                                        </Text>
                                                                    )}
                                                                </Pressable>
                                                            )}
                                                        </View>

                                                        {isExpandedPlan && (ver.recipes ?? []).map((rec) => (
                                                            <View
                                                                key={rec.id}
                                                                style={{
                                                                    paddingVertical: 8,
                                                                    paddingLeft: 12,
                                                                    borderLeftWidth: 2,
                                                                    borderLeftColor: colors.border,
                                                                    gap: 4,
                                                                }}
                                                            >
                                                                <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8}}>
                                                                    <Text style={{color: colors.text, fontSize: 12, fontWeight: '700', flex: 1}}>
                                                                        {rec.title}
                                                                    </Text>
                                                                    <Pressable
                                                                        disabled={exportingRecipeId === rec.id}
                                                                        onPress={() => void handleExportToRecipeApp(rec)}
                                                                        style={[styles.cancelBtn, {borderColor: colors.primary, paddingVertical: 4, paddingHorizontal: 8}]}
                                                                    >
                                                                        {exportingRecipeId === rec.id ? (
                                                                            <ActivityIndicator size="small" color={colors.primary}/>
                                                                        ) : (
                                                                            <Text style={{color: colors.primary, fontSize: 11, fontWeight: '700'}}>
                                                                                + Recettes
                                                                            </Text>
                                                                        )}
                                                                    </Pressable>
                                                                </View>

                                                                <Text style={{color: colors.subtext, fontSize: 11}}>
                                                                    {(rec.ingredientsJson ?? [])
                                                                        .map((ing) => [ing.name, [ing.qty, ing.unit].filter(Boolean).join(' ')].filter(Boolean).join(' '))
                                                                        .join(' · ') || 'Aucun ingrédient'}
                                                                </Text>

                                                                {rec.sourceUrl ? <RecipeLinkPreview url={rec.sourceUrl} colors={colors}/> : null}
                                                            </View>
                                                        ))}
                                                    </View>
                                                );
                                            })}
                                        </View>
                                    );
                                })}
                            </ScrollView>
                        )}
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    jobBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginHorizontal: 14,
        marginTop: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 10,
        borderWidth: 1,
    },
    jobBannerText: {flex: 1, fontSize: 13, fontWeight: '600'},
    container: {flex: 1},
    headerBtn: {marginLeft: 16, marginRight: 8},
    tabBar: {flexDirection: 'row', borderBottomWidth: 1},
    tabItem: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 12,
    },
    tabText: {fontSize: 13, fontWeight: '600'},
    errorBanner: {marginHorizontal: 14, marginTop: 10, padding: 10, borderRadius: 8, borderWidth: 1},
    scrollContent: {padding: 14, paddingBottom: 96, gap: 12},
    card: {borderRadius: 12, borderWidth: 1, overflow: 'hidden'},
    cardHeader: {flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8},
    cardMetaRow: {flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4},
    dayBadge: {fontSize: 12, fontWeight: '700'},
    stylePill: {
        fontSize: 11,
        fontWeight: '600',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 999,
        overflow: 'hidden',
    },
    cardTitle: {fontSize: 15, fontWeight: '700'},
    cardSub: {fontSize: 12, marginTop: 2},
    noteText: {fontSize: 12, fontStyle: 'italic', marginTop: 4},
    cardActions: {flexDirection: 'row', alignItems: 'center', gap: 2},
    iconBtn: {padding: 6},
    swapChipBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 8,
        borderWidth: 1,
    },
    tableWrap: {borderTopWidth: 1, padding: 12, gap: 8},
    tableRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 6,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    tdName: {flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1},
    tdText: {fontSize: 13, flexShrink: 1},
    strike: {textDecorationLine: 'line-through'},
    rowActionBtn: {padding: 4},
    inlineInputRow: {flexDirection: 'row', gap: 6, alignItems: 'center'},
    input: {flex: 1, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13},
    qtyInput: {width: 58, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 8, fontSize: 13},
    storeToggleMini: {borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 9},
    addBtn: {width: 38, height: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center'},
    sectionCard: {borderRadius: 12, borderWidth: 1, padding: 14, gap: 6},
    sectionTitle: {fontSize: 15, fontWeight: '700'},
    prefRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 7,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    prefLabel: {fontSize: 14},
    rowBetween: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6},
    rowGap: {flexDirection: 'row', alignItems: 'center', gap: 4},
    chipRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8},
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 5,
    },
    segmentRow: {flexDirection: 'row', gap: 6, marginTop: 6},
    segmentBtn: {flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8, borderWidth: 1},
    bottomBar: {position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, borderTopWidth: 1},
    dualBarRow: {flexDirection: 'row', gap: 8, alignItems: 'center'},
    secondaryCtaBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 13,
        borderRadius: 10,
        borderWidth: 1.5,
    },
    secondaryCtaText: {fontSize: 13, fontWeight: '700'},
    ctaBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 13,
        borderRadius: 10,
    },
    ctaText: {color: '#fff', fontSize: 14, fontWeight: '700'},
    disabled: {opacity: 0.55},
    modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18},
    modalCard: {borderRadius: 14, borderWidth: 1, padding: 16},
    editModalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 16,
    },
    editModalSub: {fontSize: 12, marginTop: 2},
    fieldGroup: {marginBottom: 14},
    labelRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6},
    fieldLabel: {fontSize: 13, fontWeight: '600', marginBottom: 6},
    noteInput: {minHeight: 104, paddingTop: 10},
    modalActions: {flexDirection: 'row', justifyContent: 'flex-end', gap: 10},
    cancelBtn: {paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, borderWidth: 1},
    applyBtn: {paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8},
});
