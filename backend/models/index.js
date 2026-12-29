const {DataTypes, Op, literal} = require('sequelize');
const sequelize = require('../config/db');

const User = sequelize.define('User', {
    id: {type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true},
    email: {type: DataTypes.STRING, unique: true, allowNull: false},
    firstName: {type: DataTypes.STRING, allowNull: false},
    lastName: {type: DataTypes.STRING, allowNull: false},
    passwordHash: DataTypes.STRING,
    authorizedDevices: {
        type: DataTypes.JSONB,
        defaultValue: [],
        allowNull: false
    },
    deviceTokens: {
        type: DataTypes.JSONB,
        defaultValue: {},
    }
});

const Group = sequelize.define('Group', {
    id: {type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true},
    name: {type: DataTypes.STRING, allowNull: false},
    ownerId: DataTypes.UUID
});

const UserGroup = sequelize.define('UserGroup', {
    role: {type: DataTypes.STRING, defaultValue: 'member'},
    status: {type: DataTypes.STRING, defaultValue: 'pending'}
});

const List = sequelize.define('List', {
    id: {type: DataTypes.UUID, defaultValue: literal('gen_random_uuid()'), primaryKey: true},
    name: {type: DataTypes.STRING, allowNull: false},
    isArchived: {type: DataTypes.BOOLEAN, defaultValue: false},
});

const Item = sequelize.define('Item', {
    id: {type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true},
    name: {type: DataTypes.STRING, allowNull: false},
    status: {
        type: DataTypes.ENUM('pending', 'bought', 'discarded'),
        defaultValue: 'pending'
    },
    note: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    imagePath: {
        type: DataTypes.STRING,
        allowNull: true
    },
    storeType: {
        type: DataTypes.ENUM('grocery', 'costco'),
        allowNull: false,
        defaultValue: 'grocery',
    }
});
const Type = sequelize.define('Type', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
    },
    name: {type: DataTypes.STRING, allowNull: false, unique: true}
});

const GroupMealPreferences = sequelize.define('GroupMealPreferences', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    mealPlanEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    dislikes: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    preferredStyles: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    pantryItems: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    mustUseIngredients: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    spiceLevel: {
        type: DataTypes.ENUM('none', 'mild', 'medium', 'hot'),
        allowNull: false,
        defaultValue: 'medium',
    },
    minProtein: { type: DataTypes.INTEGER, allowNull: true },
    maxCalories: { type: DataTypes.INTEGER, allowNull: true },
});

const MealPlan = sequelize.define('MealPlan', {
    id: {type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true},
    weekStart: {type: DataTypes.DATEONLY, allowNull: false},
    status: {
        type: DataTypes.ENUM('active', 'archived'),
        allowNull: false,
        defaultValue: 'active'
    }
});

const MealPlanRecipe = sequelize.define('MealPlanRecipe', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    title: { type: DataTypes.STRING, allowNull: false },
    style: { type: DataTypes.STRING, allowNull: true },
    prepMin: { type: DataTypes.INTEGER, allowNull: true },
    sourceUrl: { type: DataTypes.TEXT, allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
    calories: { type: DataTypes.INTEGER, allowNull: true },
    proteinG: { type: DataTypes.INTEGER, allowNull: true },
    spiceLevel: {
        type: DataTypes.ENUM('none', 'mild', 'medium', 'hot'),
        allowNull: true,
    },
    isLocked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    ingredientsJson: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
});


sequelize.beforeSync(async () => {
    await sequelize.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');
});

// Relationships
Group.hasMany(List, {onDelete: 'CASCADE', foreignKey: 'GroupId'});
List.belongsTo(Group, {foreignKey: 'GroupId'});

List.hasMany(Item, {onDelete: 'CASCADE', foreignKey: 'ListId'});
Item.belongsTo(List, {foreignKey: 'ListId'});

User.belongsToMany(Group, {through: UserGroup});
Group.belongsToMany(User, {through: UserGroup, onDelete: 'CASCADE'});

UserGroup.belongsTo(User);
UserGroup.belongsTo(Group, {onDelete: 'CASCADE', foreignKey: 'GroupId'});
Group.hasMany(UserGroup, {onDelete: 'CASCADE', foreignKey: 'GroupId'});

Type.hasMany(Item, {foreignKey: 'TypeId'});
Item.belongsTo(Type, {foreignKey: 'TypeId', as: 'type'});

Group.hasOne(GroupMealPreferences, {onDelete: 'CASCADE', foreignKey: {name: 'GroupId', unique: true}});
GroupMealPreferences.belongsTo(Group, {foreignKey: 'GroupId'});

Group.hasMany(MealPlan, {onDelete: 'CASCADE', foreignKey: 'GroupId'});
MealPlan.belongsTo(Group, {foreignKey: 'GroupId'});

MealPlan.hasMany(MealPlanRecipe, {onDelete: 'CASCADE', foreignKey: 'MealPlanId', as: 'recipes'});
MealPlanRecipe.belongsTo(MealPlan, {foreignKey: 'MealPlanId'});

module.exports = {
    Group, List, Item, User, UserGroup, Type, GroupMealPreferences,
    MealPlan, MealPlanRecipe, sequelize, Op
};