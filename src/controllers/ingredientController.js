
const prisma = require("../lib/prisma");

// ========================================
// CREATE INGREDIENT
// POST /api/ingredients
// ========================================
const createIngredient = async (req, res) => {
  try {
    const {
      name,
      description,
      quantity = 0,
      minimumStock = 0,
      costPerUnit = 0,
      stockUnitId,
    } = req.body;

    if (!name || !stockUnitId) {
      return res.status(400).json({
        message: "Ingredient name and stockUnitId are required",
      });
    }

    const parsedStockUnitId = Number(stockUnitId);
    const parsedQuantity = Number(quantity);
    const parsedMinimumStock = Number(minimumStock);
    const parsedCostPerUnit = Number(costPerUnit);

    if (!name.trim()) {
      return res.status(400).json({
        message: "Ingredient name cannot be empty",
      });
    }

    if (
      !Number.isInteger(parsedStockUnitId) ||
      parsedStockUnitId <= 0
    ) {
      return res.status(400).json({
        message: "Invalid stockUnitId",
      });
    }

    if (
      !Number.isFinite(parsedQuantity) ||
      parsedQuantity < 0 ||
      !Number.isFinite(parsedMinimumStock) ||
      parsedMinimumStock < 0 ||
      !Number.isFinite(parsedCostPerUnit) ||
      parsedCostPerUnit < 0
    ) {
      return res.status(400).json({
        message: "Quantity, minimumStock and costPerUnit must be non-negative numbers",
      });
    }

    const unit = await prisma.unit.findUnique({
      where: { id: parsedStockUnitId },
    });

    if (!unit) {
      return res.status(404).json({
        message: "Stock unit not found",
      });
    }

    const ingredient = await prisma.ingredient.create({
      data: {
        name: name.trim(),
        description,
        quantity: parsedQuantity,
        minimumStock: parsedMinimumStock,
        costPerUnit: parsedCostPerUnit,
        stockUnitId: parsedStockUnitId,
      },
      include: {
        stockUnit: true,
      },
    });

    return res.status(201).json({
      message: "Ingredient created successfully",
      ingredient,
    });
  } catch (error) {
    console.error("Create ingredient error:", error);

    if (error.code === "P2002") {
      return res.status(409).json({
        message: "An ingredient with this name already exists",
      });
    }

    return res.status(500).json({
      message: "Failed to create ingredient",
    });
  }
};

// ========================================
// GET ALL INGREDIENTS
// GET /api/ingredients
// ========================================
const getAllIngredients = async (req, res) => {
  try {
    const ingredients = await prisma.ingredient.findMany({
      include: {
        stockUnit: true,
      },
      orderBy: {
        name: "asc",
      },
    });

    return res.status(200).json({
      count: ingredients.length,
      ingredients,
    });
  } catch (error) {
    console.error("Get ingredients error:", error);

    return res.status(500).json({
      message: "Failed to fetch ingredients",
    });
  }
};

// ========================================
// GET INGREDIENT BY ID
// GET /api/ingredients/:id
// ========================================
const getIngredientById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid ingredient ID",
      });
    }

    const ingredient = await prisma.ingredient.findUnique({
      where: { id },
      include: {
        stockUnit: true,
        recipes: {
          include: {
            menuItem: true,
            unit: true,
          },
        },
      },
    });

    if (!ingredient) {
      return res.status(404).json({
        message: "Ingredient not found",
      });
    }

    return res.status(200).json({
      ingredient,
    });
  } catch (error) {
    console.error("Get ingredient error:", error);

    return res.status(500).json({
      message: "Failed to fetch ingredient",
    });
  }
};

// ========================================
// UPDATE INGREDIENT
// PUT /api/ingredients/:id
// ========================================
const updateIngredient = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const {
      name,
      description,
      minimumStock,
      costPerUnit,
      stockUnitId,
      isActive,
    } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid ingredient ID",
      });
    }

    const existingIngredient = await prisma.ingredient.findUnique({
      where: { id },
    });

    if (!existingIngredient) {
      return res.status(404).json({
        message: "Ingredient not found",
      });
    }

    const data = {};

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          message: "Ingredient name cannot be empty",
        });
      }

      data.name = name.trim();
    }

    if (description !== undefined) {
      data.description = description;
    }

    if (minimumStock !== undefined) {
      const parsedMinimumStock = Number(minimumStock);

      if (
        !Number.isFinite(parsedMinimumStock) ||
        parsedMinimumStock < 0
      ) {
        return res.status(400).json({
          message: "minimumStock must be a non-negative number",
        });
      }

      data.minimumStock = parsedMinimumStock;
    }

    if (costPerUnit !== undefined) {
      const parsedCostPerUnit = Number(costPerUnit);

      if (
        !Number.isFinite(parsedCostPerUnit) ||
        parsedCostPerUnit < 0
      ) {
        return res.status(400).json({
          message: "costPerUnit must be a non-negative number",
        });
      }

      data.costPerUnit = parsedCostPerUnit;
    }

    if (stockUnitId !== undefined) {
      const parsedStockUnitId = Number(stockUnitId);

      if (
        !Number.isInteger(parsedStockUnitId) ||
        parsedStockUnitId <= 0
      ) {
        return res.status(400).json({
          message: "Invalid stockUnitId",
        });
      }

      const unit = await prisma.unit.findUnique({
        where: { id: parsedStockUnitId },
      });

      if (!unit) {
        return res.status(404).json({
          message: "Stock unit not found",
        });
      }

      if (parsedStockUnitId !== existingIngredient.stockUnitId) {
        return res.status(400).json({
          message: "Changing stock units requires stock conversion and is not supported here",
        });
      }
    }

    if (isActive !== undefined) {
      if (typeof isActive !== "boolean") {
        return res.status(400).json({
          message: "isActive must be true or false",
        });
      }

      data.isActive = isActive;
    }

    const updatedIngredient = await prisma.ingredient.update({
      where: { id },
      data,
      include: {
        stockUnit: true,
      },
    });

    return res.status(200).json({
      message: "Ingredient updated successfully",
      ingredient: updatedIngredient,
    });
  } catch (error) {
    console.error("Update ingredient error:", error);

    if (error.code === "P2002") {
      return res.status(409).json({
        message: "An ingredient with this name already exists",
      });
    }

    return res.status(500).json({
      message: "Failed to update ingredient",
    });
  }
};

// ========================================
// DELETE INGREDIENT (SOFT DELETE)
// DELETE /api/ingredients/:id
// ========================================
const deleteIngredient = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid ingredient ID",
      });
    }

    const existingIngredient = await prisma.ingredient.findUnique({
      where: { id },
    });

    if (!existingIngredient) {
      return res.status(404).json({
        message: "Ingredient not found",
      });
    }

    if (!existingIngredient.isActive) {
      return res.status(400).json({
        message: "Ingredient is already inactive",
      });
    }

    const ingredient = await prisma.ingredient.update({
      where: { id },
      data: {
        isActive: false,
      },
    });

    return res.status(200).json({
      message: "Ingredient deactivated successfully",
      ingredient,
    });
  } catch (error) {
    console.error("Delete ingredient error:", error);

    return res.status(500).json({
      message: "Failed to deactivate ingredient",
    });
  }
};

// ========================================
// EXPORT CONTROLLERS
// ========================================
module.exports = {
  createIngredient,
  getAllIngredients,
  getIngredientById,
  updateIngredient,
  deleteIngredient,
};
