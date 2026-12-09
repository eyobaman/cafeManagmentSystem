
const prisma = require("../lib/prisma");

// Helper: validate recipe fields and related records
const validateRecipeData = async (
  tx,
  menuItemId,
  ingredientId,
  unitId,
  quantity
) => {
  if (!Number.isInteger(menuItemId) || menuItemId <= 0) {
    throw new Error("Invalid menu item ID");
  }

  if (!Number.isInteger(ingredientId) || ingredientId <= 0) {
    throw new Error("Invalid ingredient ID");
  }

  if (!Number.isInteger(unitId) || unitId <= 0) {
    throw new Error("Invalid unit ID");
  }

  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error("Recipe quantity must be positive");
  }

  const menuItem = await tx.menuItem.findUnique({
    where: { id: menuItemId },
  });

  if (!menuItem) {
    throw new Error("Menu item not found");
  }

  const ingredient = await tx.ingredient.findUnique({
    where: { id: ingredientId },
    include: { stockUnit: true },
  });

  if (!ingredient) {
    throw new Error("Ingredient not found");
  }

  if (!ingredient.isActive) {
    throw new Error("Ingredient is inactive");
  }

  const unit = await tx.unit.findUnique({
    where: { id: unitId },
  });

  if (!unit) {
    throw new Error("Unit not found");
  }

  if (unit.type !== ingredient.stockUnit.type) {
    throw new Error(
      "Recipe unit type must match the ingredient stock unit type"
    );
  }
};

// POST /api/recipes
const createRecipe = async (req, res) => {
  try {
    const menuItemId = Number(req.body.menuItemId);
    const ingredientId = Number(req.body.ingredientId);
    const unitId = Number(req.body.unitId);
    const quantity = Number(req.body.quantity);

    const recipe = await prisma.$transaction(async (tx) => {
      await validateRecipeData(
        tx,
        menuItemId,
        ingredientId,
        unitId,
        quantity
      );

      return tx.recipe.create({
        data: {
          menuItemId,
          ingredientId,
          unitId,
          quantity,
        },
        include: {
          menuItem: true,
          ingredient: {
            include: { stockUnit: true },
          },
          unit: true,
        },
      });
    });

    return res.status(201).json({
      message: "Recipe created successfully",
      recipe,
    });
  } catch (error) {
    console.error("Create recipe error:", error);

    if (error.code === "P2002") {
      return res.status(409).json({
        message: "This ingredient already exists in this menu item's recipe",
      });
    }

    const knownErrors = [
      "Invalid menu item ID",
      "Invalid ingredient ID",
      "Invalid unit ID",
      "Recipe quantity must be positive",
      "Menu item not found",
      "Ingredient not found",
      "Ingredient is inactive",
      "Unit not found",
      "Recipe unit type must match the ingredient stock unit type",
    ];

    return res.status(knownErrors.includes(error.message) ? 400 : 500).json({
      message: error.message || "Failed to create recipe",
    });
  }
};

// GET /api/recipes
const getAllRecipes = async (req, res) => {
  try {
    const recipes = await prisma.recipe.findMany({
      include: {
        menuItem: true,
        ingredient: {
          include: { stockUnit: true },
        },
        unit: true,
      },
      orderBy: {
        id: "asc",
      },
    });

    return res.status(200).json({
      count: recipes.length,
      recipes,
    });
  } catch (error) {
    console.error("Get recipes error:", error);

    return res.status(500).json({
      message: "Failed to retrieve recipes",
    });
  }
};

// GET /api/recipes/:id
const getRecipeById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid recipe ID",
      });
    }

    const recipe = await prisma.recipe.findUnique({
      where: { id },
      include: {
        menuItem: true,
        ingredient: {
          include: { stockUnit: true },
        },
        unit: true,
      },
    });

    if (!recipe) {
      return res.status(404).json({
        message: "Recipe not found",
      });
    }

    return res.status(200).json({ recipe });
  } catch (error) {
    console.error("Get recipe error:", error);

    return res.status(500).json({
      message: "Failed to retrieve recipe",
    });
  }
};

// PUT /api/recipes/:id
const updateRecipe = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid recipe ID",
      });
    }

    const existingRecipe = await prisma.recipe.findUnique({
      where: { id },
    });

    if (!existingRecipe) {
      return res.status(404).json({
        message: "Recipe not found",
      });
    }

    const menuItemId =
      req.body.menuItemId !== undefined
        ? Number(req.body.menuItemId)
        : existingRecipe.menuItemId;

    const ingredientId =
      req.body.ingredientId !== undefined
        ? Number(req.body.ingredientId)
        : existingRecipe.ingredientId;

    const unitId =
      req.body.unitId !== undefined
        ? Number(req.body.unitId)
        : existingRecipe.unitId;

    const quantity =
      req.body.quantity !== undefined
        ? Number(req.body.quantity)
        : Number(existingRecipe.quantity);

    await validateRecipeData(
      prisma,
      menuItemId,
      ingredientId,
      unitId,
      quantity
    );

    const recipe = await prisma.recipe.update({
      where: { id },
      data: {
        menuItemId,
        ingredientId,
        unitId,
        quantity,
      },
      include: {
        menuItem: true,
        ingredient: {
          include: { stockUnit: true },
        },
        unit: true,
      },
    });

    return res.status(200).json({
      message: "Recipe updated successfully",
      recipe,
    });
  } catch (error) {
    console.error("Update recipe error:", error);

    if (error.code === "P2002") {
      return res.status(409).json({
        message: "This ingredient already exists in this menu item's recipe",
      });
    }

    const knownErrors = [
      "Invalid menu item ID",
      "Invalid ingredient ID",
      "Invalid unit ID",
      "Recipe quantity must be positive",
      "Menu item not found",
      "Ingredient not found",
      "Ingredient is inactive",
      "Unit not found",
      "Recipe unit type must match the ingredient stock unit type",
    ];

    return res.status(knownErrors.includes(error.message) ? 400 : 500).json({
      message: error.message || "Failed to update recipe",
    });
  }
};

// DELETE /api/recipes/:id
const deleteRecipe = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid recipe ID",
      });
    }

    const existingRecipe = await prisma.recipe.findUnique({
      where: { id },
    });

    if (!existingRecipe) {
      return res.status(404).json({
        message: "Recipe not found",
      });
    }

    await prisma.recipe.delete({
      where: { id },
    });

    return res.status(200).json({
      message: "Recipe deleted successfully",
    });
  } catch (error) {
    console.error("Delete recipe error:", error);

    return res.status(500).json({
      message: "Failed to delete recipe",
    });
  }
};

module.exports = {
  createRecipe,
  getAllRecipes,
  getRecipeById,
  updateRecipe,
  deleteRecipe,
};
