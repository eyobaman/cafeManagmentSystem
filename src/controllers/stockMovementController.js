
const prisma = require("../lib/prisma");

// ========================================
// CREATE STOCK MOVEMENT
// POST /api/stock-movements
// ========================================
const createStockMovement = async (req, res) => {
  try {
    const {
      ingredientId,
      type,
      quantity,
      unitCost,
      reference,
      notes,
    } = req.body;

    const userId = req.user.id;

    const parsedIngredientId = Number(ingredientId);
    const parsedQuantity = Number(quantity);
    const parsedUnitCost =
      unitCost !== undefined ? Number(unitCost) : undefined;

    const validTypes = [
      "PURCHASE",
      "SALE",
      "WASTE",
      "ADJUSTMENT",
      "RETURN",
    ];

    if (
      !Number.isInteger(parsedIngredientId) ||
      parsedIngredientId <= 0
    ) {
      return res.status(400).json({
        message: "Valid ingredientId is required",
      });
    }

    if (!validTypes.includes(type)) {
      return res.status(400).json({
        message: "Invalid stock movement type",
      });
    }

    if (
      !Number.isFinite(parsedQuantity) ||
      parsedQuantity === 0
    ) {
      return res.status(400).json({
        message: "Quantity must be a non-zero number",
      });
    }

    if (
      type !== "ADJUSTMENT" &&
      parsedQuantity < 0
    ) {
      return res.status(400).json({
        message: "Quantity must be positive for this movement type",
      });
    }

    if (
      parsedUnitCost !== undefined &&
      (!Number.isFinite(parsedUnitCost) || parsedUnitCost < 0)
    ) {
      return res.status(400).json({
        message: "Unit cost must be a non-negative number",
      });
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const ingredient = await tx.ingredient.findUnique({
          where: { id: parsedIngredientId },
        });

        if (!ingredient) {
          throw new Error("Ingredient not found");
        }

        if (!ingredient.isActive) {
          throw new Error("Ingredient is inactive");
        }

        const currentQuantity = Number(ingredient.quantity);

        let stockChange;

        if (type === "ADJUSTMENT") {
          stockChange = parsedQuantity;
        } else if (
          type === "PURCHASE" ||
          type === "RETURN"
        ) {
          stockChange = parsedQuantity;
        } else {
          stockChange = -parsedQuantity;
        }

        const newQuantity = Number(
          (currentQuantity + stockChange).toFixed(3)
        );

        if (newQuantity < 0) {
          throw new Error("Insufficient stock");
        }

        const movement = await tx.stockMovement.create({
          data: {
            ingredientId: parsedIngredientId,
            userId,
            type,
            quantity: parsedQuantity,
            unitCost: parsedUnitCost,
            reference,
            notes,
          },
          include: {
            ingredient: {
              include: {
                stockUnit: true,
              },
            },
            user: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        });

        const updatedIngredient = await tx.ingredient.update({
          where: { id: parsedIngredientId },
          data: {
            quantity: newQuantity,
          },
        });

        return {
          movement,
          updatedIngredient,
        };
      },
      {
        isolationLevel: "Serializable",
      }
    );

    return res.status(201).json({
      message: "Stock movement recorded successfully",
      movement: result.movement,
      currentStock: result.updatedIngredient.quantity,
    });
  } catch (error) {
    console.error("Create stock movement error:", error);

    if (error.code === "P2034") {
      return res.status(409).json({
        message: "Concurrent stock update detected. Please try again.",
      });
    }

    const statusCode =
      error.message === "Ingredient not found"
        ? 404
        : error.message === "Ingredient is inactive" ||
          error.message === "Insufficient stock"
        ? 400
        : 500;

    return res.status(statusCode).json({
      message: error.message || "Failed to record stock movement",
    });
  }
};

// ========================================
// GET ALL STOCK MOVEMENTS
// GET /api/stock-movements
// ========================================
const getAllStockMovements = async (req, res) => {
  try {
    const movements = await prisma.stockMovement.findMany({
      include: {
        ingredient: {
          include: {
            stockUnit: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return res.status(200).json({
      count: movements.length,
      movements,
    });
  } catch (error) {
    console.error("Get stock movements error:", error);

    return res.status(500).json({
      message: "Failed to fetch stock movements",
    });
  }
};

// ========================================
// GET STOCK MOVEMENT BY ID
// GET /api/stock-movements/:id
// ========================================
const getStockMovementById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid stock movement ID",
      });
    }

    const movement = await prisma.stockMovement.findUnique({
      where: { id },
      include: {
        ingredient: {
          include: {
            stockUnit: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!movement) {
      return res.status(404).json({
        message: "Stock movement not found",
      });
    }

    return res.status(200).json({
      movement,
    });
  } catch (error) {
    console.error("Get stock movement error:", error);

    return res.status(500).json({
      message: "Failed to fetch stock movement",
    });
  }
};

// ========================================
// EXPORT CONTROLLERS
// ========================================
module.exports = {
  createStockMovement,
  getAllStockMovements,
  getStockMovementById,
};
