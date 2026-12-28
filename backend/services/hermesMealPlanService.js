// services/hermesMealPlanService.js

const HERMES_URL = (process.env.HERMES_MEAL_PLAN_URL || 'http://192.168.1.190:9119').replace(/\/+$/, '');
const HERMES_TOKEN = process.env.HERMES_MEAL_PLAN_TOKEN || '';
const HERMES_PROFILE = process.env.HERMES_MEAL_PLAN_PROFILE || 'grocery-meal-planner';
const HERMES_TIMEOUT_MS = Number(process.env.HERMES_MEAL_PLAN_TIMEOUT_MS) || 60000;

function stripMarkdownFences(text) {
    return String(text || '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
}

function normalizeIngredients(ingredients, validTypeIds) {
    if (!Array.isArray(ingredients)) return [];
    return ingredients
        .filter((ing) => ing && typeof ing.name === 'string' && ing.name.trim())
        .map((ing) => ({
            name: ing.name.trim(),
            qty: ing.qty != null ? String(ing.qty).trim() : '',
            unit: ing.unit != null ? String(ing.unit).trim() : '',
            typeId: validTypeIds.has(Number(ing.typeId)) ? Number(ing.typeId) : null,
            storeType: ing.storeType === 'costco' ? 'costco' : 'grocery',
        }));
}

function normalizeRecipe(r, validTypeIds) {
    if (!r || typeof r !== 'object') return null;
    const title = String(r.title || '').trim();
    if (!title) return null;

    return {
        title,
        sourceUrl: typeof r.sourceUrl === 'string' && r.sourceUrl.trim() ? r.sourceUrl.trim() : null,
        calories: Number.isFinite(Number(r.calories)) ? Number(r.calories) : null,
        proteinG: Number.isFinite(Number(r.proteinG)) ? Number(r.proteinG) : null,
        spiceLevel: ['none', 'mild', 'medium', 'hot'].includes(r.spiceLevel) ? r.spiceLevel : null,
        ingredients: normalizeIngredients(r.ingredients, validTypeIds),
    };
}

async function callHermesSkill(skill, payload) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HERMES_TIMEOUT_MS);

    try {
        const res = await fetch(
            `${HERMES_URL}/v1/chat/completions?profile=${encodeURIComponent(HERMES_PROFILE)}`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(HERMES_TOKEN ? { Authorization: `Bearer ${HERMES_TOKEN}` } : {}),
                },
                body: JSON.stringify({
                    model: HERMES_PROFILE,
                    messages: [
                        { role: 'user', content: `${skill}:\n${JSON.stringify(payload)}` },
                    ],
                    temperature: 0.4,
                }),
                signal: controller.signal,
            }
        );

        if (!res.ok) {
            const body = await res.text().catch(() => '');
            throw new Error(`Hermes skill "${skill}" failed with HTTP ${res.status}: ${body.slice(0, 300)}`);
        }

        const data = await res.json();
        const rawContent = data?.choices?.[0]?.message?.content ?? data?.response ?? '';
        const cleaned = stripMarkdownFences(rawContent);

        try {
            return JSON.parse(cleaned);
        } catch (parseErr) {
            throw new Error(
                `Hermes skill "${skill}" returned invalid JSON: ${cleaned.slice(0, 300)}`
            );
        }
    } finally {
        clearTimeout(timer);
    }
}

exports.generateWeeklyRecipes = async ({
                                           count = 5,
                                           prefs = {},
                                           includedIngredients = [],
                                           types = [],
                                       } = {}) => {
    const validTypeIds = new Set(types.map((t) => Number(t.id)));
    const data = await callHermesSkill('weekly-meal-plan', {
        count,
        prefs,
        includedIngredients,
        types,
    });

    const recipes = Array.isArray(data?.recipes) ? data.recipes : [];
    return recipes
        .slice(0, count)
        .map((r) => normalizeRecipe(r, validTypeIds))
        .filter(Boolean);
};

exports.swapSingleRecipe = async ({
                                      rejectedTitle,
                                      reason = '',
                                      existingTitles = [],
                                      prefs = {},
                                      types = [],
                                  } = {}) => {
    const validTypeIds = new Set(types.map((t) => Number(t.id)));
    const data = await callHermesSkill('swap-single-recipe', {
        rejectedTitle,
        reason,
        existingTitles,
        prefs,
        types,
    });

    return normalizeRecipe(data, validTypeIds);
};

exports.askCulinaryQa = async ({
                                   recipeTitle = '',
                                   ingredients = [],
                                   question,
                               } = {}) => {
    const data = await callHermesSkill('culinary-qa', {
        recipeTitle,
        ingredients,
        question,
    });

    return {
        answer: typeof data?.answer === 'string' ? data.answer.trim() : '',
        suggestedSubstitutions: Array.isArray(data?.suggestedSubstitutions)
            ? data.suggestedSubstitutions
                .filter((s) => s && typeof s.replacement === 'string')
                .map((s) => ({
                    original: String(s.original || '').trim(),
                    replacement: s.replacement.trim(),
                    reason: String(s.reason || '').trim(),
                }))
            : [],
    };
};