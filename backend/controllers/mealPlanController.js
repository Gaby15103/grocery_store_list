const hermesMealPlanService = require('../services/hermesMealPlanService');
const { startMealPlanJob, getMealPlanJob } = require('../services/mealPlanJobService');


const {
    Group,
    User,
    UserGroup,
    List,
    Item,
    Type,
    GroupMealPreferences,
    MealPlan,
    MealPlanRecipe,
    sequelize
} = require('../models');

/**
 * Helper: Verify the requester belongs to the group and meal planning is enabled.
 */
async function verifyMealPlanAccess(groupId, email, options = {}) {
    const { requireEnabled = true } = options;
    if (!email) {
        return {error: 'Email header missing', status: 400};
    }

    const user = await User.findOne({where: {email}});
    if (!user) {
        return {error: 'User not found', status: 404};
    }

    const membership = await UserGroup.findOne({
        where: {GroupId: groupId, UserId: user.id}
    });
    if (!membership) {
        return {error: 'Forbidden: not a member of this group', status: 403};
    }

    const [prefs] = await GroupMealPreferences.findOrCreate({
        where: {GroupId: groupId},
        defaults: {
            mealPlanEnabled: true,
            dislikes: [],
            preferredStyles: [],
            pantryItems: [],
            mustUseIngredients: [],
            spiceLevel: 'medium',
        },
    });

    if (requireEnabled && (!prefs || !prefs.mealPlanEnabled)) {
        return {error: 'Meal planning is not enabled for this group', status: 403};
    }

    return {user, membership, prefs};
}

/**
 * GET /groups/:groupId/meal-plans/preferences
 */
exports.getPreferences = async (req, res) => {
    const {groupId} = req.params;
    const email = req.headers['x-user-email'];

    try {
        const access = await verifyMealPlanAccess(groupId, email);
        if (access.error) return res.status(access.status).json({error: access.error});

        res.status(200).json(access.prefs);
    } catch (e) {
        res.status(500).json({error: e.message});
    }
};

/**
 * PUT /groups/:groupId/meal-plans/preferences
 */
exports.updatePreferences = async (req, res) => {
    const {groupId} = req.params;
    const email = req.headers['x-user-email'];
    const {
        dislikes,
        preferredStyles,
        spiceLevel,
        minProtein,
        maxCalories,
        pantryItems,
        mustUseIngredients,
    } = req.body;

    try {
        const access = await verifyMealPlanAccess(groupId, email);
        if (access.error) return res.status(access.status).json({error: access.error});

        const normalizedPantry = Array.isArray(pantryItems)
            ? Array.from(
                new Map(
                    pantryItems
                        .filter((x) => typeof x === 'string' && x.trim().length > 0)
                        .map((x) => [x.trim().toLowerCase(), x.trim()])
                ).values()
            )
            : undefined;

        await access.prefs.update({
            ...(dislikes !== undefined && {dislikes}),
            ...(preferredStyles !== undefined && {preferredStyles}),
            ...(spiceLevel !== undefined && {spiceLevel}),
            ...(minProtein !== undefined && {minProtein}),
            ...(maxCalories !== undefined && {maxCalories}),
            ...(normalizedPantry !== undefined && {pantryItems: normalizedPantry}),
            ...(mustUseIngredients !== undefined && {mustUseIngredients}),
        });

        res.status(200).json(access.prefs);
    } catch (e) {
        res.status(500).json({error: e.message});
    }
};

/**
 * GET /groups/:groupId/meal-plans/current
 * Returns the latest active meal plan and its recipes.
 */
exports.getCurrentMealPlan = async (req, res) => {
    const {groupId} = req.params;
    const email = req.headers['x-user-email'];

    try {
        const access = await verifyMealPlanAccess(groupId, email);
        if (access.error) return res.status(access.status).json({error: access.error});

        const plan = await MealPlan.findOne({
            where: {GroupId: groupId, status: 'active'},
            include: [{model: MealPlanRecipe, as: 'recipes'}],
            order: [['createdAt', 'DESC']]
        });

        if (!plan) {
            return res.status(200).json(null);
        }

        res.status(200).json(plan);
    } catch (e) {
        res.status(500).json({error: e.message});
    }
};

/**
 * POST /groups/:groupId/meal-plans/generate
 * Creates a new active weekly meal plan using the isolated Hermes profile.
 */
exports.generateMealPlan = async (req, res) => {
    const { groupId } = req.params;
    const email = req.headers['x-user-email'];
    const { includedIngredients = [], count = 5 } = req.body;

    try {
        const access = await verifyMealPlanAccess(groupId, email);
        if (access.error) return res.status(access.status).json({ error: access.error });

        const types = await Type.findAll({ attributes: ['id', 'name'], raw: true });
        const prefsPayload = {
            dislikes: access.prefs.dislikes ?? [],
            preferredStyles: access.prefs.preferredStyles ?? [],
            spiceLevel: access.prefs.spiceLevel ?? 'medium',
            minProtein: access.prefs.minProtein ?? null,
            maxCalories: access.prefs.maxCalories ?? null,
        };

        const io = req.app.get('io') || req.io;

        const job = startMealPlanJob({
            io,
            groupId,
            payload: {
                count,
                prefs: prefsPayload,
                includedIngredients,
                types,
            },
            onComplete: async (hermesRecipes) => {
                const t = await sequelize.transaction();
                try {
                    await MealPlan.update(
                        { status: 'archived' },
                        { where: { GroupId: groupId, status: 'active' }, transaction: t }
                    );

                    const weekStart = new Date().toISOString().slice(0, 10);
                    const newPlan = await MealPlan.create(
                        { GroupId: groupId, weekStart, status: 'active' },
                        { transaction: t }
                    );

                    if (hermesRecipes.length > 0) {
                        await MealPlanRecipe.bulkCreate(
                            hermesRecipes.map((r) => ({
                                MealPlanId: newPlan.id,
                                title: r.title,
                                sourceUrl: r.sourceUrl ?? null,
                                calories: r.calories ?? null,
                                proteinG: r.proteinG ?? null,
                                spiceLevel: r.spiceLevel ?? null,
                                isLocked: false,
                                ingredientsJson: r.ingredients ?? [],
                            })),
                            { transaction: t }
                        );
                    }

                    await t.commit();

                    return MealPlan.findByPk(newPlan.id, {
                        include: [{ model: MealPlanRecipe, as: 'recipes' }],
                    });
                } catch (err) {
                    await t.rollback();
                    throw err;
                }
            },
        });

        return res.status(202).json({
            jobId: job.jobId,
            status: job.status,
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
};

exports.getMealPlanJobStatus = async (req, res) => {
    const { groupId, jobId } = req.params;
    const email = req.headers['x-user-email'];

    try {
        const access = await verifyMealPlanAccess(groupId, email, { requireEnabled: false });
        if (access.error) return res.status(access.status).json({ error: access.error });

        const job = getMealPlanJob(jobId);
        if (!job || String(job.groupId) !== String(groupId)) {
            return res.status(404).json({ error: 'Job not found' });
        }

        return res.status(200).json({
            jobId: job.jobId,
            status: job.status,
            stage: job.stage,
            elapsedMs: Date.now() - job.startedAt,
            error: job.error,
            plan: job.status === 'completed' ? job.result : undefined,
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
};

/**
 * POST /groups/:groupId/meal-plans/recipes/:recipeId/swap
 * Replaces a single recipe while keeping the rest of the plan intact.
 */
exports.swapRecipe = async (req, res) => {
    const {groupId, recipeId} = req.params;
    const email = req.headers['x-user-email'];
    const {reason = ''} = req.body;

    try {
        const access = await verifyMealPlanAccess(groupId, email);
        if (access.error) return res.status(access.status).json({error: access.error});

        const targetRecipe = await MealPlanRecipe.findByPk(recipeId, {
            include: [{model: MealPlan, required: true, where: {GroupId: groupId}}]
        });
        if (!targetRecipe) {
            return res.status(404).json({error: 'Recipe not found in this group'});
        }

        const otherRecipes = await MealPlanRecipe.findAll({
            where: {MealPlanId: targetRecipe.MealPlanId},
            attributes: ['id', 'title'],
            raw: true
        });
        const existingTitles = otherRecipes
            .filter((r) => String(r.id) !== String(targetRecipe.id))
            .map((r) => r.title);

        const types = await Type.findAll({attributes: ['id', 'name'], raw: true});
        const prefsPayload = {
            dislikes: access.prefs.dislikes ?? [],
            preferredStyles: access.prefs.preferredStyles ?? [],
            spiceLevel: access.prefs.spiceLevel ?? 'medium',
            minProtein: access.prefs.minProtein ?? null,
            maxCalories: access.prefs.maxCalories ?? null,
        };

        const replacement = await hermesMealPlanService.swapSingleRecipe({
            rejectedTitle: targetRecipe.title,
            reason,
            existingTitles,
            prefs: prefsPayload,
            types,
        });

        if (!replacement) {
            return res.status(501).json({error: 'Hermes swap worker not yet connected'});
        }

        await targetRecipe.update({
            title: replacement.title,
            sourceUrl: replacement.sourceUrl ?? null,
            calories: replacement.calories ?? null,
            proteinG: replacement.proteinG ?? null,
            spiceLevel: replacement.spiceLevel ?? null,
            ingredientsJson: replacement.ingredients ?? []
        });

        res.status(200).json(targetRecipe);
    } catch (e) {
        res.status(500).json({error: e.message});
    }
};
exports.updateRecipeMeta = async (req, res) => {
    try {
        const { groupId, recipeId } = req.params;
        const email = req.headers['x-user-email'];
        const { title, sourceUrl, notes, isLocked } = req.body ?? {};

        const access = await verifyMealPlanAccess(groupId, email, { requireEnabled: false });
        if (access.error) {
            return res.status(access.status).json({ error: access.error });
        }

        const recipe = await MealPlanRecipe.findOne({
            where: { id: recipeId },
            include: [{ model: MealPlan, where: { GroupId: groupId }, required: true }],
        });

        if (!recipe) {
            return res.status(404).json({ error: 'Recipe not found in this group meal plan.' });
        }

        if (typeof title === 'string' && title.trim()) recipe.title = title.trim();
        if (sourceUrl !== undefined) recipe.sourceUrl = sourceUrl ? String(sourceUrl).trim() : null;
        if (notes !== undefined) recipe.notes = notes ? String(notes).trim() : null;
        if (typeof isLocked === 'boolean') recipe.isLocked = isLocked;

        await recipe.save();

        const io = req.app.get('io') || req.io;
        io?.to(String(groupId)).emit('meal_plan_updated', { groupId, recipeId: recipe.id });
        return res.json(recipe);
    } catch (err) {
        const status = err.status || 500;
        return res.status(status).json({ error: err.message || 'Failed to update recipe.' });
    }
}

// GET /groups/:groupId/meal-plans/history
exports.getMealPlanHistory = async (req, res) => {
    try {
        const { groupId } = req.params;

        const plans = await MealPlan.findAll({
            where: { GroupId: groupId },
            include: [
                {
                    model: MealPlanRecipe,
                    as: 'recipes', // match your existing association alias
                },
            ],
            order: [
                ['weekStart', 'DESC'],
                ['createdAt', 'DESC'],
            ],
        });

        // Group by weekStart (YYYY-MM-DD)
        const byWeekMap = new Map();
        for (const plan of plans) {
            const weekKey = plan.weekStart;
            if (!byWeekMap.has(weekKey)) {
                byWeekMap.set(weekKey, { weekStart: weekKey, versions: [] });
            }
            byWeekMap.get(weekKey).versions.push({
                id: plan.id,
                weekStart: plan.weekStart,
                status: plan.status,
                createdAt: plan.createdAt,
                recipesCount: (plan.recipes || []).length,
                recipes: plan.recipes || [],
            });
        }

        return res.json(Array.from(byWeekMap.values()));
    } catch (err) {
        console.error('getMealPlanHistory error:', err);
        return res.status(500).json({ error: 'Impossible de charger l’historique.' });
    }
};

// POST /groups/:groupId/meal-plans/:planId/restore
exports.restoreMealPlanVersion = async (req, res) => {
    const t = await sequelize.transaction();
    try {
        const { groupId, planId } = req.params;

        const target = await MealPlan.findOne({
            where: { id: planId, GroupId: groupId },
            transaction: t,
        });
        if (!target) {
            await t.rollback();
            return res.status(404).json({ error: 'Version introuvable.' });
        }

        await MealPlan.update(
            { status: 'archived' },
            { where: { GroupId: groupId, status: 'active' }, transaction: t }
        );

        target.status = 'active';
        await target.save({ transaction: t });

        await t.commit();
        return res.json({ restoredId: target.id });
    } catch (err) {
        await t.rollback();
        console.error('restoreMealPlanVersion error:', err);
        return res.status(500).json({ error: 'Restauration impossible.' });
    }
};


/**
 * POST /lists/:listId/items/bulk
 * Bulk-inserts checked ingredients from a recipe into a grocery list.
 */
exports.bulkAddItems = async (req, res) => {
    const {listId} = req.params;
    const {groupId, items} = req.body;
    const email = req.headers['x-user-email'];

    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({error: 'items array is required'});
    }

    try {
        const list = await List.findByPk(listId);
        if (!list) {
            return res.status(404).json({error: 'List not found'});
        }

        const resolvedGroupId = groupId || list.GroupId;
        const access = await verifyMealPlanAccess(resolvedGroupId, email);
        if (access.error) return res.status(access.status).json({error: access.error});

        const rows = items.map((ing) => ({
            name: String(ing.name).trim(),
            status: 'pending',
            ListId: listId,
            note: ing.qty ? `${ing.qty} ${ing.unit || ''}`.trim() : (ing.note || null),
            TypeId: ing.typeId || null,
            storeType: ing.storeType === 'costco' ? 'costco' : 'grocery'
        }));

        const created = await Item.bulkCreate(rows);

        if (req.io && resolvedGroupId) {
            req.io.to(String(resolvedGroupId)).emit('list_synced', {listId});
        }

        res.status(201).json(created);
    } catch (e) {
        res.status(500).json({error: e.message});
    }
};

/**
 * Hermes part
 */

function verifyHermesSecret(req) {
    const expected = process.env.HERMES_INGEST_SECRET;
    if (!expected) return { error: 'HERMES_INGEST_SECRET not configured', status: 500 };
    if (req.headers['x-hermes-secret'] !== expected) {
        return { error: 'Invalid Hermes secret', status: 401 };
    }
    return { ok: true };
}

/**
 * GET /hermes/groups/:groupId/config
 * Single source of truth for the cron skill (replaces static lists in SOUL.md/SKILL.md).
 */
exports.getHermesConfig = async (req, res) => {
    const auth = verifyHermesSecret(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });

    const { groupId } = req.params;
    try {
        const [prefs] = await GroupMealPreferences.findOrCreate({
            where: { GroupId: groupId },
            defaults: {
                mealPlanEnabled: true,
                dislikes: [],
                preferredStyles: [],
                pantryItems: [],
                mustUseIngredients: [],
                spiceLevel: 'medium',
            },
        });

        // Only send food categories to avoid mapping Orzo -> Produits ménagers (id: 4)
        const EXCLUDED_TYPE_NAMES = new Set(['Produits ménagers', 'Hygiène et pharmacie']);
        const allTypes = await Type.findAll({ attributes: ['id', 'name'], raw: true });
        const types = allTypes.filter((t) => !EXCLUDED_TYPE_NAMES.has(t.name));

        return res.status(200).json({
            groupId,
            mealPlanEnabled: prefs.mealPlanEnabled,
            count: 5,
            prefs: {
                preferredStyles: prefs.preferredStyles ?? [],
                dislikes: prefs.dislikes ?? [],
                pantryItems: prefs.pantryItems ?? [],
                mustUseIngredients: prefs.mustUseIngredients ?? [],
                spiceLevel: prefs.spiceLevel ?? 'medium',
                minProtein: prefs.minProtein ?? null,
                maxCalories: prefs.maxCalories ?? null,
            },
            types,
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
};

/**
 * POST /hermes/groups/:groupId/meal-plans/ingest
 * Receives the completed JSON plan from the Hermes cron skill and stores it in Postgres.
 */
exports.ingestHermesMealPlan = async (req, res) => {
    const auth = verifyHermesSecret(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });

    const { groupId } = req.params;
    const { recipes = [], source = 'cron' } = req.body ?? {};

    if (!Array.isArray(recipes) || recipes.length === 0) {
        return res.status(400).json({ error: 'recipes array is required' });
    }

    try {
        const validTypes = await Type.findAll({ attributes: ['id'], raw: true });
        const validTypeIds = new Set(validTypes.map((t) => Number(t.id)));

        const normalized = recipes
            .filter((r) => r && typeof r.title === 'string' && r.title.trim())
            .map((r) => ({
                title: r.title.trim(),
                sourceUrl: typeof r.sourceUrl === 'string' && r.sourceUrl.trim() ? r.sourceUrl.trim() : null,
                calories: Number.isFinite(Number(r.calories)) ? Number(r.calories) : null,
                proteinG: Number.isFinite(Number(r.proteinG)) ? Number(r.proteinG) : null,
                spiceLevel: ['none', 'mild', 'medium', 'hot'].includes(r.spiceLevel) ? r.spiceLevel : null,
                ingredientsJson: Array.isArray(r.ingredients)
                    ? r.ingredients
                        .filter((ing) => ing && typeof ing.name === 'string' && ing.name.trim())
                        .map((ing) => ({
                            name: ing.name.trim(),
                            qty: ing.qty != null ? String(ing.qty).trim() : '',
                            unit: ing.unit != null ? String(ing.unit).trim() : '',
                            typeId: validTypeIds.has(Number(ing.typeId)) ? Number(ing.typeId) : null,
                            storeType: ing.storeType === 'costco' ? 'costco' : 'grocery',
                        }))
                    : [],
            }));

        const t = await sequelize.transaction();
        try {
            await MealPlan.update(
                { status: 'archived' },
                { where: { GroupId: groupId, status: 'active' }, transaction: t }
            );

            const weekStart = new Date().toISOString().slice(0, 10);
            const newPlan = await MealPlan.create(
                { GroupId: groupId, weekStart, status: 'active' },
                { transaction: t }
            );

            await MealPlanRecipe.bulkCreate(
                normalized.map((r) => ({
                    MealPlanId: newPlan.id,
                    title: r.title,
                    sourceUrl: r.sourceUrl,
                    calories: r.calories,
                    proteinG: r.proteinG,
                    spiceLevel: r.spiceLevel,
                    isLocked: false,
                    ingredientsJson: r.ingredientsJson,
                })),
                { transaction: t }
            );

            await t.commit();

            const created = await MealPlan.findByPk(newPlan.id, {
                include: [{ model: MealPlanRecipe, as: 'recipes' }],
            });

            const io = req.app.get('io') || req.io;
            io?.to(String(groupId)).emit('mealPlan:completed', {
                jobId: `cron-${newPlan.id}`,
                groupId,
                plan: created,
                source,
            });

            return res.status(201).json({ ok: true, mealPlanId: newPlan.id, count: normalized.length });
        } catch (err) {
            await t.rollback();
            throw err;
        }
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
};