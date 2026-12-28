import React, {useMemo, useState} from 'react';
import {Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,} from 'react-native';
import {Stack, useLocalSearchParams, useRouter} from 'expo-router';
import {Ionicons} from '@expo/vector-icons';
import {useTheme} from '@/context/themeContext';
import {SpiceLevel, StoreType} from '@/types/models';

type TabKey = 'plan' | 'config';
type SwapReasonKey = 'too_similar' | 'too_spicy' | 'too_long' | 'custom_url';

interface StyleOption {
    id: string;
    label: string;
    enabled: boolean;
}

interface MockIngredient {
    name: string;
    qty: string;
    unit: string;
    storeType: StoreType;
    checked: boolean;
    substitutedFor?: string;
}

interface MockRecipe {
    id: string;
    day: string;
    title: string;
    style: string;
    spiceLevel: SpiceLevel;
    calories: number;
    proteinG: number;
    prepMin: number;
    isLocked: boolean;
    sourceUrl?: string;
    notes?: string;
    ingredients: MockIngredient[];
}

const INITIAL_STYLES: StyleOption[] = [
    {id: 'asian', label: 'Asiatique', enabled: true},
    {id: 'mexican', label: 'Mexicain', enabled: true},
    {id: 'italian', label: 'Italien', enabled: true},
    {id: 'mediterranean', label: 'Méditerranéen', enabled: false},
    {id: 'comfort', label: 'Réconfortant', enabled: true},
    {id: 'quick', label: 'Rapide (< 25 min)', enabled: true},
    {id: 'veg', label: 'Végétarien', enabled: false},
    {id: 'bbq', label: 'Grill / BBQ', enabled: false},
];

const INITIAL_RECIPES: MockRecipe[] = [
    {
        id: 'r1',
        day: 'Lundi',
        title: 'Bol poulet teriyaki & riz jasmin',
        style: 'Asiatique',
        spiceLevel: 'mild',
        calories: 620,
        proteinG: 44,
        prepMin: 25,
        isLocked: false,
        sourceUrl: 'https://recipes.gaby15103.org/recipes',
        notes: 'Garder un peu de sauce à part.',
        ingredients: [
            {name: 'Poitrine de poulet', qty: '600', unit: 'g', storeType: 'costco', checked: false},
            {name: 'Riz jasmin', qty: '2', unit: 'tasses', storeType: 'costco', checked: true},
            {name: 'Brocoli', qty: '1', unit: 'tête', storeType: 'grocery', checked: false},
            {name: 'Sauce teriyaki', qty: '1', unit: 'bouteille', storeType: 'grocery', checked: false},
        ],
    },
    {
        id: 'r2',
        day: 'Mardi',
        title: 'Tacos bœuf épicé & salsa mangue',
        style: 'Mexicain',
        spiceLevel: 'medium',
        calories: 580,
        proteinG: 36,
        prepMin: 20,
        isLocked: true,
        ingredients: [
            {name: 'Bœuf haché maigre', qty: '500', unit: 'g', storeType: 'costco', checked: false},
            {name: 'Tortillas de maïs', qty: '12', unit: 'u', storeType: 'grocery', checked: false},
            {name: 'Mangue', qty: '1', unit: 'u', storeType: 'grocery', checked: false},
        ],
    },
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
    {key: 'custom_url', label: 'Remplacer par mon URL / note'},
];

export default function MealPlanScreen() {
    const router = useRouter();
    const {listId = ''} = useLocalSearchParams<{ groupId?: string; listId?: string }>();
    const {colors} = useTheme();

    const [activeTab, setActiveTab] = useState<TabKey>('plan');
    const [recipes, setRecipes] = useState<MockRecipe[]>(INITIAL_RECIPES);
    const [expandedId, setExpandedId] = useState<string | null>('r1');

    // Preferences & overflow-safe ingredient lists
    const [stylesList, setStylesList] = useState<StyleOption[]>(INITIAL_STYLES);
    const [newStyleInput, setNewStyleInput] = useState('');
    const [pantryList, setPantryList] = useState<string[]>([
        'Riz jasmin', 'Huile sésame', 'Sauce soja', 'Ail', 'Oignons', 'Sel', 'Poivre', 'Vinaigre riz', 'Miel', 'Gingembre', 'Œufs',
    ]);
    const [mustUseList, setMustUseList] = useState<string[]>(['Poulet']);
    const [excludeList, setExcludeList] = useState<string[]>(['Olives', 'Céleri']);
    const [pantryFilter, setPantryFilter] = useState('');
    const [pantryExpanded, setPantryExpanded] = useState(false);

    const [pantryInput, setPantryInput] = useState('');
    const [mustUseInput, setMustUseInput] = useState('');
    const [excludeInput, setExcludeInput] = useState('');
    const [spiceLevel, setSpiceLevel] = useState<SpiceLevel>('mild');
    const [mealCount, setMealCount] = useState(5);

    // Quick add ingredient inside a recipe
    const [quickIngName, setQuickIngName] = useState('');
    const [quickIngQty, setQuickIngQty] = useState('');
    const [quickIngStore, setQuickIngStore] = useState<StoreType>('grocery');

    // Guided swap / override modal (structured, not raw chat)
    const [swapTarget, setSwapTarget] = useState<MockRecipe | null>(null);
    const [swapReason, setSwapReason] = useState<SwapReasonKey>('too_similar');
    const [overrideUrl, setOverrideUrl] = useState('');
    const [overrideNote, setOverrideNote] = useState('');

    // Add alongside your other modal states in MealPlanScreen
    const [editTarget, setEditTarget] = useState<MockRecipe | null>(null);
    const [editTitle, setEditTitle] = useState('');
    const [editUrl, setEditUrl] = useState('');
    const [editNote, setEditNote] = useState('');

    const filteredPantry = useMemo(() => {
        const q = pantryFilter.trim().toLowerCase();
        const base = q ? pantryList.filter((x) => x.toLowerCase().includes(q)) : pantryList;
        return pantryExpanded ? base : base.slice(0, 6);
    }, [pantryList, pantryFilter, pantryExpanded]);

    const missingCounts = useMemo(() => {
        let grocery = 0;
        let costco = 0;
        recipes.forEach((r) => {
            r.ingredients.forEach((ing) => {
                if (!ing.checked) {
                    if (ing.storeType === 'costco') costco += 1;
                    else grocery += 1;
                }
            });
        });
        return {grocery, costco, total: grocery + costco};
    }, [recipes]);

    const addChip = (
        raw: string,
        setter: React.Dispatch<React.SetStateAction<string[]>>,
        clear: React.Dispatch<React.SetStateAction<string>>
    ) => {
        const val = raw.trim();
        if (!val) return;
        setter((prev) => (prev.some((x) => x.toLowerCase() === val.toLowerCase()) ? prev : [...prev, val]));
        clear('');
    };

    const openEditMetaModal = (recipe: MockRecipe) => {
        setEditTarget(recipe);
        setEditTitle(recipe.title);
        setEditUrl(recipe.sourceUrl ?? '');
        setEditNote(recipe.notes ?? '');
    };

    const saveRecipeMeta = () => {
        if (!editTarget) return;
        const cleanedUrl = editUrl.trim();
        const cleanedNote = editNote.trim();

        setRecipes((prev) =>
            prev.map((r) =>
                r.id === editTarget.id
                    ? {
                        ...r,
                        title: editTitle.trim() || r.title,
                        sourceUrl: cleanedUrl || undefined,
                        notes: cleanedNote || undefined,
                    }
                    : r
            )
        );
        setEditTarget(null);
    };

    const addCustomStyle = () => {
        const label = newStyleInput.trim();
        if (!label) return;
        const id = `${label.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`;
        setStylesList((prev) => [...prev, {id, label, enabled: true}]);
        setNewStyleInput('');
    };

    const toggleIngredient = (recipeId: string, idx: number) => {
        setRecipes((prev) =>
            prev.map((r) => {
                if (r.id !== recipeId) return r;
                return {
                    ...r,
                    ingredients: r.ingredients.map((ing, i) =>
                        i === idx ? {...ing, checked: !ing.checked} : ing
                    ),
                };
            })
        );
    };

    const addRecipeIngredient = (recipeId: string) => {
        const name = quickIngName.trim();
        if (!name) return;
        setRecipes((prev) =>
            prev.map((r) => {
                if (r.id !== recipeId) return r;
                return {
                    ...r,
                    ingredients: [
                        ...r.ingredients,
                        {name, qty: quickIngQty.trim() || '1', unit: '', storeType: quickIngStore, checked: false},
                    ],
                };
            })
        );
        setQuickIngName('');
        setQuickIngQty('');
    };

    const openSwapModal = (recipe: MockRecipe) => {
        setSwapTarget(recipe);
        setSwapReason('too_similar');
        setOverrideUrl(recipe.sourceUrl ?? '');
        setOverrideNote(recipe.notes ?? '');
    };

    const applySwapOrOverride = () => {
        if (!swapTarget) return;
        setRecipes((prev) =>
            prev.map((r) => {
                if (r.id !== swapTarget.id) return r;
                if (swapReason === 'custom_url') {
                    return {
                        ...r,
                        sourceUrl: overrideUrl.trim() || r.sourceUrl,
                        notes: overrideNote.trim() || r.notes,
                    };
                }
                return {
                    ...r,
                    title: `${r.title} (variante ${swapReason.replace('_', ' ')})`,
                    notes: overrideNote.trim() || r.notes,
                };
            })
        );
        setSwapTarget(null);
    };

    const enabledStylesCount = stylesList.filter((s) => s.enabled).length;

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
                }}
            />

            <View style={[styles.tabBar, {backgroundColor: colors.card, borderBottomColor: colors.border}]}>
                <Pressable
                    onPress={() => setActiveTab('plan')}
                    style={[styles.tabItem, activeTab === 'plan' && {
                        borderBottomColor: colors.primary,
                        borderBottomWidth: 2
                    }]}
                >
                    <Ionicons name="calendar-outline" size={18}
                              color={activeTab === 'plan' ? colors.primary : colors.subtext}/>
                    <Text style={[styles.tabText, {color: activeTab === 'plan' ? colors.primary : colors.subtext}]}>
                        Semaine ({recipes.length})
                    </Text>
                </Pressable>
                <Pressable
                    onPress={() => setActiveTab('config')}
                    style={[styles.tabItem, activeTab === 'config' && {
                        borderBottomColor: colors.primary,
                        borderBottomWidth: 2
                    }]}
                >
                    <Ionicons name="options-outline" size={18}
                              color={activeTab === 'config' ? colors.primary : colors.subtext}/>
                    <Text style={[styles.tabText, {color: activeTab === 'config' ? colors.primary : colors.subtext}]}>
                        Préférences ({enabledStylesCount})
                    </Text>
                </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent}>
                {activeTab === 'plan' ? (
                    recipes.map((recipe) => {
                        const expanded = expandedId === recipe.id;
                        return (
                            <View key={recipe.id}
                                  style={[styles.card, {backgroundColor: colors.card, borderColor: colors.border}]}>
                                <Pressable style={styles.cardHeader}
                                           onPress={() => setExpandedId(expanded ? null : recipe.id)}>
                                    <View style={{flex: 1}}>
                                        <View style={styles.cardMetaRow}>
                                            <Text style={[styles.dayBadge, {color: colors.primary}]}>{recipe.day}</Text>
                                            <Text style={[styles.stylePill, {
                                                backgroundColor: `${colors.primary}20`,
                                                color: colors.primary
                                            }]}>
                                                {recipe.style}
                                            </Text>
                                        </View>
                                        <Text style={[styles.cardTitle, {color: colors.text}]}>{recipe.title}</Text>
                                        <Text style={[styles.cardSub, {color: colors.subtext}]}>
                                            {recipe.calories} kcal · {recipe.proteinG}g prot. · {recipe.prepMin} min
                                        </Text>
                                        {recipe.notes ? (
                                            <Text style={[styles.noteText, {color: colors.subtext}]} numberOfLines={2}>
                                                Note : {recipe.notes}
                                            </Text>
                                        ) : null}
                                    </View>
                                    <View style={styles.cardActions}>
                                        <Pressable
                                            onPress={() =>
                                                setRecipes((prev) =>
                                                    prev.map((r) => (r.id === recipe.id ? {
                                                        ...r,
                                                        isLocked: !r.isLocked
                                                    } : r))
                                                )
                                            }
                                            style={styles.iconBtn}
                                        >
                                            <Ionicons
                                                name={recipe.isLocked ? 'lock-closed' : 'lock-open-outline'}
                                                size={20}
                                                color={recipe.isLocked ? colors.primary : colors.subtext}
                                            />
                                        </Pressable>
                                        <Pressable onPress={() => openSwapModal(recipe)} style={styles.iconBtn}>
                                            <Ionicons name="swap-horizontal" size={20} color={colors.text}/>
                                        </Pressable>
                                        <Pressable onPress={() => openEditMetaModal(recipe)} style={styles.iconBtn}>
                                            <Ionicons name="create-outline" size={20} color={colors.text}/>
                                        </Pressable>
                                    </View>
                                </Pressable>

                                {expanded && (
                                    <View style={[styles.tableWrap, {borderTopColor: colors.border}]}>
                                        {recipe.ingredients.map((ing, idx) => (
                                            <View key={`${recipe.id}-${idx}`}
                                                  style={[styles.tableRow, {borderBottomColor: colors.border}]}>
                                                <Pressable style={styles.tdName}
                                                           onPress={() => toggleIngredient(recipe.id, idx)}>
                                                    <Ionicons
                                                        name={ing.checked ? 'checkbox' : 'square-outline'}
                                                        size={18}
                                                        color={ing.checked ? colors.primary : colors.subtext}
                                                    />
                                                    <Text
                                                        style={[styles.tdText, {color: ing.checked ? colors.subtext : colors.text}, ing.checked && styles.strike]}>
                                                        {ing.name} {ing.qty ? `(${ing.qty} ${ing.unit})` : ''}
                                                    </Text>
                                                </Pressable>
                                                <Pressable
                                                    onPress={() =>
                                                        Alert.alert(
                                                            'Ajout direct',
                                                            `Ajouter "${ing.name}" (${ing.storeType}) à la liste ${listId || 'active'} ?`
                                                        )
                                                    }
                                                    style={styles.rowActionBtn}
                                                >
                                                    <Ionicons name="add-circle-outline" size={18}
                                                              color={colors.primary}/>
                                                </Pressable>
                                            </View>
                                        ))}

                                        {/* Add missing/substitute ingredient to this recipe */}
                                        <View style={styles.inlineInputRow}>
                                            <TextInput
                                                style={[styles.input, {
                                                    color: colors.text,
                                                    borderColor: colors.border,
                                                    backgroundColor: colors.inputBg ?? colors.background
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
                                                    backgroundColor: colors.inputBg ?? colors.background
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
                                            <Pressable style={[styles.addBtn, {backgroundColor: colors.primary}]}
                                                       onPress={() => addRecipeIngredient(recipe.id)}>
                                                <Ionicons name="add" size={20} color="#fff"/>
                                            </Pressable>
                                        </View>

                                        {recipe.sourceUrl ? (
                                            <Pressable style={styles.sourceBtn}
                                                       onPress={() => void Linking.openURL(recipe.sourceUrl!)}>
                                                <Ionicons name="open-outline" size={14} color={colors.primary}/>
                                                <Text style={{color: colors.primary, fontSize: 12, fontWeight: '600'}}>
                                                    {recipe.sourceUrl}
                                                </Text>
                                            </Pressable>
                                        ) : null}
                                    </View>
                                )}
                            </View>
                        );
                    })
                ) : (
                    <>
                        {/* Styles + Add custom style */}
                        <View style={[styles.sectionCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                            <Text style={[styles.sectionTitle, {color: colors.text}]}>Styles de la semaine</Text>
                            {stylesList.map((item) => (
                                <View key={item.id} style={[styles.prefRow, {borderBottomColor: colors.border}]}>
                                    <Text style={[styles.prefLabel, {color: colors.text}]}>{item.label}</Text>
                                    <Switch
                                        value={item.enabled}
                                        onValueChange={() =>
                                            setStylesList((prev) => prev.map((s) => (s.id === item.id ? {
                                                ...s,
                                                enabled: !s.enabled
                                            } : s)))
                                        }
                                        trackColor={{false: colors.border, true: colors.primary}}
                                    />
                                </View>
                            ))}
                            <View style={[styles.inlineInputRow, {marginTop: 10}]}>
                                <TextInput
                                    style={[styles.input, {
                                        color: colors.text,
                                        borderColor: colors.border,
                                        backgroundColor: colors.inputBg ?? colors.background
                                    }]}
                                    placeholder="Ajouter un style (ex. Coréen, Ramen)..."
                                    placeholderTextColor={colors.subtext}
                                    value={newStyleInput}
                                    onChangeText={setNewStyleInput}
                                    onSubmitEditing={addCustomStyle}
                                />
                                <Pressable style={[styles.addBtn, {backgroundColor: colors.primary}]}
                                           onPress={addCustomStyle}>
                                    <Ionicons name="add" size={20} color="#fff"/>
                                </Pressable>
                            </View>
                        </View>

                        {/* Overflow-safe Pantry (already have) */}
                        <View style={[styles.sectionCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                            <View style={styles.rowBetween}>
                                <Text style={[styles.sectionTitle, {color: colors.text}]}>Garde-manger
                                    ({pantryList.length})</Text>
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
                                    backgroundColor: colors.inputBg ?? colors.background
                                }]}
                                placeholder="Filtrer le garde-manger..."
                                placeholderTextColor={colors.subtext}
                                value={pantryFilter}
                                onChangeText={setPantryFilter}
                            />
                            <View style={styles.chipRow}>
                                {filteredPantry.map((item) => (
                                    <Pressable
                                        key={item}
                                        style={[styles.chip, {borderColor: colors.border}]}
                                        onPress={() => setPantryList((prev) => prev.filter((x) => x !== item))}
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
                                        backgroundColor: colors.inputBg ?? colors.background
                                    }]}
                                    placeholder="Déjà à la maison..."
                                    placeholderTextColor={colors.subtext}
                                    value={pantryInput}
                                    onChangeText={setPantryInput}
                                    onSubmitEditing={() => addChip(pantryInput, setPantryList, setPantryInput)}
                                />
                                <Pressable style={[styles.addBtn, {backgroundColor: colors.primary}]}
                                           onPress={() => addChip(pantryInput, setPantryList, setPantryInput)}>
                                    <Ionicons name="add" size={20} color="#fff"/>
                                </Pressable>
                            </View>
                        </View>

                        {/* Must-use & Exclude */}
                        <View style={[styles.sectionCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                            <Text style={[styles.sectionTitle, {color: colors.text}]}>À utiliser cette semaine</Text>
                            <View style={styles.chipRow}>
                                {mustUseList.map((item) => (
                                    <Pressable key={item} style={[styles.chip, {borderColor: colors.primary}]}
                                               onPress={() => setMustUseList((p) => p.filter((x) => x !== item))}>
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
                                        backgroundColor: colors.inputBg ?? colors.background
                                    }]}
                                    placeholder="Ingrédient prioritaire..."
                                    placeholderTextColor={colors.subtext}
                                    value={mustUseInput}
                                    onChangeText={setMustUseInput}
                                />
                                <Pressable style={[styles.addBtn, {backgroundColor: colors.primary}]}
                                           onPress={() => addChip(mustUseInput, setMustUseList, setMustUseInput)}>
                                    <Ionicons name="add" size={20} color="#fff"/>
                                </Pressable>
                            </View>

                            <Text style={[styles.sectionTitle, {color: colors.text, marginTop: 14}]}>Exclusions
                                strictes</Text>
                            <View style={styles.chipRow}>
                                {excludeList.map((item) => (
                                    <Pressable key={item} style={[styles.chip, {borderColor: '#ef4444'}]}
                                               onPress={() => setExcludeList((p) => p.filter((x) => x !== item))}>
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
                                        backgroundColor: colors.inputBg ?? colors.background
                                    }]}
                                    placeholder="Exclure un aliment..."
                                    placeholderTextColor={colors.subtext}
                                    value={excludeInput}
                                    onChangeText={setExcludeInput}
                                />
                                <Pressable style={[styles.addBtn, {backgroundColor: '#ef4444'}]}
                                           onPress={() => addChip(excludeInput, setExcludeList, setExcludeInput)}>
                                    <Ionicons name="add" size={20} color="#fff"/>
                                </Pressable>
                            </View>
                        </View>

                        {/* Spice level (sister) & count */}
                        <View style={[styles.sectionCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                            <Text style={[styles.sectionTitle, {color: colors.text}]}>Épices (référence sœur) &
                                volume</Text>
                            <View style={styles.segmentRow}>
                                {SPICE_OPTIONS.map((opt) => {
                                    const active = spiceLevel === opt.value;
                                    return (
                                        <Pressable
                                            key={opt.value}
                                            onPress={() => setSpiceLevel(opt.value)}
                                            style={[styles.segmentBtn, {
                                                borderColor: active ? colors.primary : colors.border,
                                                backgroundColor: active ? colors.primary : 'transparent'
                                            }]}
                                        >
                                            <Text style={{
                                                color: active ? '#fff' : colors.text,
                                                fontSize: 12,
                                                fontWeight: '600'
                                            }}>{opt.label}</Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                            <View style={styles.rowBetween}>
                                <Text style={[styles.prefLabel, {color: colors.text}]}>Repas / semaine
                                    : {mealCount}</Text>
                                <View style={styles.rowGap}>
                                    <Pressable onPress={() => setMealCount((c) => Math.max(1, c - 1))}
                                               style={styles.iconBtn}>
                                        <Ionicons name="remove-circle-outline" size={24} color={colors.text}/>
                                    </Pressable>
                                    <Pressable onPress={() => setMealCount((c) => Math.min(7, c + 1))}
                                               style={styles.iconBtn}>
                                        <Ionicons name="add-circle-outline" size={24} color={colors.text}/>
                                    </Pressable>
                                </View>
                            </View>
                        </View>
                    </>
                )}
            </ScrollView>

            <View style={[styles.bottomBar, {backgroundColor: colors.card, borderTopColor: colors.border}]}>
                <Pressable style={[styles.ctaBtn, {backgroundColor: colors.primary}]}
                           onPress={() => setActiveTab(activeTab === 'plan' ? 'config' : 'plan')}>
                    <Ionicons name={activeTab === 'plan' ? 'cart-outline' : 'sparkles-outline'} size={18} color="#fff"/>
                    <Text style={styles.ctaText}>
                        {activeTab === 'plan'
                            ? `Importer ${missingCounts.total} manquants (${missingCounts.grocery} épicerie · ${missingCounts.costco} Costco)`
                            : 'Appliquer les préférences (Maquette)'}
                    </Text>
                </Pressable>
            </View>

            {/* Guided Swap / Override Modal */}
            <Modal visible={!!swapTarget} transparent animationType="fade" onRequestClose={() => setSwapTarget(null)}>
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalCard, {backgroundColor: colors.card, borderColor: colors.border}]}>
                        <Text style={[styles.sectionTitle, {color: colors.text}]}>Ajuster : {swapTarget?.title}</Text>
                        <View style={styles.chipRow}>
                            {SWAP_REASONS.map((r) => (
                                <Pressable
                                    key={r.key}
                                    onPress={() => setSwapReason(r.key)}
                                    style={[styles.chip, {
                                        borderColor: swapReason === r.key ? colors.primary : colors.border,
                                        backgroundColor: swapReason === r.key ? `${colors.primary}20` : 'transparent'
                                    }]}
                                >
                                    <Text style={{
                                        color: swapReason === r.key ? colors.primary : colors.text,
                                        fontSize: 12
                                    }}>{r.label}</Text>
                                </Pressable>
                            ))}
                        </View>
                        {swapReason === 'custom_url' && (
                            <TextInput
                                style={[styles.input, {
                                    marginBottom: 8,
                                    color: colors.text,
                                    borderColor: colors.border,
                                    backgroundColor: colors.inputBg ?? colors.background
                                }]}
                                placeholder="URL de la meilleure recette trouvée..."
                                placeholderTextColor={colors.subtext}
                                value={overrideUrl}
                                onChangeText={setOverrideUrl}
                            />
                        )}
                        <TextInput
                            style={[styles.input, {
                                marginBottom: 12,
                                color: colors.text,
                                borderColor: colors.border,
                                backgroundColor: colors.inputBg ?? colors.background
                            }]}
                            placeholder="Note courte (ex. remplacer par sushi maison)..."
                            placeholderTextColor={colors.subtext}
                            value={overrideNote}
                            onChangeText={setOverrideNote}
                        />
                        <View style={styles.modalActions}>
                            <Pressable onPress={() => setSwapTarget(null)} style={styles.iconBtn}>
                                <Text style={{color: colors.subtext}}>Annuler</Text>
                            </Pressable>
                            <Pressable onPress={applySwapOrOverride}
                                       style={[styles.applyBtn, {backgroundColor: colors.primary}]}>
                                <Text style={{color: '#fff', fontWeight: '700'}}>Appliquer</Text>
                            </Pressable>
                        </View>
                    </View>
                </View>
            </Modal>
            <Modal
                visible={!!editTarget}
                transparent
                animationType="fade"
                onRequestClose={() => setEditTarget(null)}
            >
                <View style={styles.modalOverlay}>
                    <View
                        style={[
                            styles.modalCard,
                            {backgroundColor: colors.card, borderColor: colors.border},
                        ]}
                    >
                        {/* Header */}
                        <View style={styles.editModalHeader}>
                            <View>
                                <Text style={[styles.sectionTitle, {color: colors.text}]}>
                                    Modifier la recette
                                </Text>
                                {editTarget?.day ? (
                                    <Text style={[styles.editModalSub, {color: colors.subtext}]}>
                                        {editTarget.day} · Ajustement manuel (sans appel Hermes)
                                    </Text>
                                ) : null}
                            </View>
                            <Pressable onPress={() => setEditTarget(null)} hitSlop={8}>
                                <Ionicons name="close" size={22} color={colors.subtext}/>
                            </Pressable>
                        </View>

                        {/* Title */}
                        <View style={styles.fieldGroup}>
                            <Text style={[styles.fieldLabel, {color: colors.text}]}>Titre</Text>
                            <TextInput
                                style={[
                                    styles.input,
                                    {
                                        color: colors.text,
                                        borderColor: colors.border,
                                        backgroundColor: colors.inputBg ?? colors.background,
                                    },
                                ]}
                                placeholder="Ex. Bol poulet teriyaki & riz jasmin"
                                placeholderTextColor={colors.subtext}
                                value={editTitle}
                                onChangeText={setEditTitle}
                            />
                        </View>

                        {/* Source URL */}
                        <View style={styles.fieldGroup}>
                            <View style={styles.labelRow}>
                                <Text style={[styles.fieldLabel, {color: colors.text}]}>
                                    Lien de la recette
                                </Text>
                                {editUrl.trim().length > 0 && (
                                    <Pressable onPress={() => setEditUrl('')} hitSlop={6}>
                                        <Text style={{color: colors.primary, fontSize: 12, fontWeight: '600'}}>
                                            Effacer
                                        </Text>
                                    </Pressable>
                                )}
                            </View>
                            <TextInput
                                style={[
                                    styles.input,
                                    {
                                        color: colors.text,
                                        borderColor: colors.border,
                                        backgroundColor: colors.inputBg ?? colors.background,
                                    },
                                ]}
                                placeholder="https://recipes.gaby15103.org/..."
                                placeholderTextColor={colors.subtext}
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="url"
                                value={editUrl}
                                onChangeText={setEditUrl}
                            />
                        </View>

                        {/* Notes */}
                        <View style={styles.fieldGroup}>
                            <Text style={[styles.fieldLabel, {color: colors.text}]}>Notes</Text>
                            <TextInput
                                style={[
                                    styles.input,
                                    styles.noteInput,
                                    {
                                        color: colors.text,
                                        borderColor: colors.border,
                                        backgroundColor: colors.inputBg ?? colors.background,
                                    },
                                ]}
                                placeholder="Substitutions, niveau d'épices, cuisson, remarques..."
                                placeholderTextColor={colors.subtext}
                                multiline
                                numberOfLines={4}
                                textAlignVertical="top"
                                value={editNote}
                                onChangeText={setEditNote}
                            />
                        </View>

                        {/* Actions */}
                        <View style={styles.modalActions}>
                            <Pressable
                                onPress={() => setEditTarget(null)}
                                style={[styles.cancelBtn, {borderColor: colors.border}]}
                            >
                                <Text style={{color: colors.text, fontWeight: '600'}}>Annuler</Text>
                            </Pressable>
                            <Pressable
                                onPress={saveRecipeMeta}
                                style={[styles.applyBtn, {backgroundColor: colors.primary}]}
                            >
                                <Text style={{color: '#fff', fontWeight: '700'}}>Enregistrer</Text>
                            </Pressable>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    editModalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 16,
    },
    editModalSub: {
        fontSize: 12,
        marginTop: 2,
    },
    fieldGroup: {
        marginBottom: 14,
    },
    labelRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 6,
    },
    fieldLabel: {
        fontSize: 13,
        fontWeight: '600',
        marginBottom: 6,
    },
    noteInput: {
        minHeight: 104,
        paddingTop: 10,
    },
    cancelBtn: {
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 8,
        borderWidth: 1,
    },
    container: {flex: 1},
    headerBtn: {marginLeft: 16, marginRight: 8},
    tabBar: {flexDirection: 'row', borderBottomWidth: 1},
    tabItem: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 12
    },
    tabText: {fontSize: 13, fontWeight: '600'},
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
        overflow: 'hidden'
    },
    cardTitle: {fontSize: 15, fontWeight: '700'},
    cardSub: {fontSize: 12, marginTop: 2},
    noteText: {fontSize: 12, fontStyle: 'italic', marginTop: 4},
    cardActions: {flexDirection: 'row', alignItems: 'center'},
    iconBtn: {padding: 6},
    tableWrap: {borderTopWidth: 1, padding: 12, gap: 8},
    tableRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 6,
        borderBottomWidth: StyleSheet.hairlineWidth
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
    sourceBtn: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4},
    sectionCard: {borderRadius: 12, borderWidth: 1, padding: 14, gap: 6},
    sectionTitle: {fontSize: 15, fontWeight: '700'},
    prefRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 7,
        borderBottomWidth: StyleSheet.hairlineWidth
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
        paddingVertical: 5
    },
    segmentRow: {flexDirection: 'row', gap: 6, marginTop: 6},
    segmentBtn: {flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8, borderWidth: 1},
    bottomBar: {position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, borderTopWidth: 1},
    ctaBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 13,
        borderRadius: 10
    },
    ctaText: {color: '#fff', fontSize: 14, fontWeight: '700'},
    modalOverlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18},
    modalCard: {borderRadius: 14, borderWidth: 1, padding: 16},
    modalActions: {flexDirection: 'row', justifyContent: 'flex-end', gap: 10},
    applyBtn: {paddingHorizontal: 16, paddingVertical: 9, borderRadius: 8},
});