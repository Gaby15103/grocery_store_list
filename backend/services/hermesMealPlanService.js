const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const HERMES_CONTAINER = process.env.HERMES_CONTAINER || 'homelab-hermes';
const HERMES_PROFILE = process.env.HERMES_MEAL_PLAN_PROFILE || 'grocery-meal-planner';
const HERMES_TIMEOUT_MS = Number(process.env.HERMES_MEAL_PLAN_TIMEOUT_MS || 420000);

function extractJsonPayload(raw) {
    const text = String(raw || '').trim();
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    const candidate = fenced ? fenced[1].trim() : text;

    try {
        return JSON.parse(candidate);
    } catch {
        const firstObj = candidate.indexOf('{');
        const firstArr = candidate.indexOf('[');
        const start =
            firstObj === -1 ? firstArr : firstArr === -1 ? firstObj : Math.min(firstObj, firstArr);
        const end = Math.max(candidate.lastIndexOf('}'), candidate.lastIndexOf(']'));

        if (start !== -1 && end > start) {
            return JSON.parse(candidate.slice(start, end + 1));
        }
        throw new Error(`Hermes returned non-JSON output: ${text.slice(0, 300)}`);
    }
}

async function runHermesPrompt(
    prompt,
    { profile = HERMES_PROFILE, timeoutMs = HERMES_TIMEOUT_MS } = {}
) {
    const { stdout } = await execFileAsync(
        'docker',
        ['exec', '-i', HERMES_CONTAINER, 'hermes', '-p', profile, '-z', prompt],
        {
            timeout: timeoutMs,
            maxBuffer: 4 * 1024 * 1024,
        }
    );
    return extractJsonPayload(stdout);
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
    const src = r && r.recipe ? r.recipe : r;
    if (!src || typeof src !== 'object') return null;
    const title = String(src.title || '').trim();
    if (!title) return null;

    return {
        title,
        sourceUrl: typeof src.sourceUrl === 'string' && src.sourceUrl.trim() ? src.sourceUrl.trim() : null,
        calories: Number.isFinite(Number(src.calories)) ? Number(src.calories) : null,
        proteinG: Number.isFinite(Number(src.proteinG)) ? Number(src.proteinG) : null,
        spiceLevel: ['none', 'mild', 'medium', 'hot'].includes(src.spiceLevel) ? src.spiceLevel : null,
        ingredients: normalizeIngredients(src.ingredients, validTypeIds),
    };
}

function buildSkillPrompt(skill, schemaHint, payload) {
    return [
        `Skill: ${skill}`,
        'Respond with ONLY valid JSON matching this structure (no prose, no markdown outside JSON):',
        schemaHint,
        'Input:',
        JSON.stringify(payload),
    ].join('\n');
}

async function generateWeeklyRecipes({
                                         count = 5,
                                         prefs = {},
                                         includedIngredients = [],
                                         types = [],
                                     } = {}) {
    const validTypeIds = new Set(types.map((t) => Number(t.id)));
    const data = await runHermesPrompt(
        buildSkillPrompt(
            'weekly-meal-plan',
            '{"recipes":[{"title":"","sourceUrl":null,"calories":0,"proteinG":0,"spiceLevel":"mild","ingredients":[{"name":"","qty":"","unit":"","typeId":null,"storeType":"grocery"}]}]}',
            { count, prefs, includedIngredients, types }
        )
    );

    const recipes = Array.isArray(data && data.recipes) ? data.recipes : [];
    return recipes
        .slice(0, count)
        .map((r) => normalizeRecipe(r, validTypeIds))
        .filter(Boolean);
}

async function swapSingleRecipe({
                                    rejectedTitle,
                                    reason = '',
                                    existingTitles = [],
                                    prefs = {},
                                    types = [],
                                } = {}) {
    const validTypeIds = new Set(types.map((t) => Number(t.id)));
    const data = await runHermesPrompt(
        buildSkillPrompt(
            'swap-single-recipe',
            '{"title":"","sourceUrl":null,"calories":0,"proteinG":0,"spiceLevel":"mild","ingredients":[{"name":"","qty":"","unit":"","typeId":null,"storeType":"grocery"}]}',
            { rejectedTitle, reason, existingTitles, prefs, types }
        )
    );

    return normalizeRecipe(data, validTypeIds);
}

async function askCulinaryQa({
                                 recipeTitle = '',
                                 ingredients = [],
                                 question,
                             } = {}) {
    const data = await runHermesPrompt(
        buildSkillPrompt(
            'culinary-qa',
            '{"answer":"","suggestedSubstitutions":[{"original":"","replacement":"","reason":""}]}',
            { recipeTitle, ingredients, question }
        )
    );

    return {
        answer: typeof (data && data.answer) === 'string' ? data.answer.trim() : '',
        suggestedSubstitutions: Array.isArray(data && data.suggestedSubstitutions)
            ? data.suggestedSubstitutions
                .filter((s) => s && typeof s.replacement === 'string')
                .map((s) => ({
                    original: String(s.original || '').trim(),
                    replacement: s.replacement.trim(),
                    reason: String(s.reason || '').trim(),
                }))
            : [],
    };
}

module.exports = {
    runHermesPrompt,
    generateWeeklyRecipes,
    swapSingleRecipe,
    askCulinaryQa,
};