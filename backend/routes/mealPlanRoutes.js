const express = require('express');
const router = express.Router();
const mealPlanController = require('../controllers/mealPlanController');

// Group meal-plan preferences
router.get('/groups/:groupId/meal-plans/preferences', mealPlanController.getPreferences);
router.put('/groups/:groupId/meal-plans/preferences', mealPlanController.updatePreferences);

// Meal plan read, generate, and single-recipe swap
router.get('/groups/:groupId/meal-plans/current', mealPlanController.getCurrentMealPlan);
router.post('/groups/:groupId/meal-plans/generate', mealPlanController.generateMealPlan);
router.post('/groups/:groupId/meal-plans/recipes/:recipeId/swap', mealPlanController.swapRecipe);
router.patch('/groups/:groupId/meal-plans/recipes/:recipeId', mealPlanController.updateRecipeMeta);
router.get('/groups/:groupId/meal-plans/jobs/:jobId', mealPlanController.getMealPlanJobStatus);

router.get('/hermes/groups/:groupId/config', mealPlanController.getHermesConfig);
router.post('/hermes/groups/:groupId/meal-plans/ingest', mealPlanController.ingestHermesMealPlan);

// Bulk import checked recipe ingredients into a grocery list
router.post('/lists/:listId/items/bulk', mealPlanController.bulkAddItems);

router.get('/groups/:groupId/meal-plans/history', authenticate, mealPlanController.getMealPlanHistory);
router.post('/groups/:groupId/meal-plans/:planId/restore', authenticate, mealPlanController.restoreMealPlanVersion);

module.exports = router;