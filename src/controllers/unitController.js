
const prisma = require("../lib/prisma");

// ========================================
// CREATE UNIT
// POST /api/units
// ========================================
const createUnit = async (req, res) => {
  try {
    const { name, symbol, type, conversionFactor } = req.body;

    if (!name || !symbol || !type || conversionFactor === undefined) {
      return res.status(400).json({
        message: "Name, symbol, type and conversionFactor are required",
      });
    }

    const validTypes = ["WEIGHT", "VOLUME", "COUNT"];

    if (!validTypes.includes(type)) {
      return res.status(400).json({
        message: "Invalid unit type",
      });
    }

    const parsedConversionFactor = Number(conversionFactor);

    if (
      !Number.isFinite(parsedConversionFactor) ||
      parsedConversionFactor <= 0
    ) {
      return res.status(400).json({
        message: "Conversion factor must be a positive number",
      });
    }

    if (
      typeof name !== "string" ||
      typeof symbol !== "string" ||
      !name.trim() ||
      !symbol.trim()
    ) {
      return res.status(400).json({
        message: "Name and symbol cannot be empty",
      });
    }

    const unit = await prisma.unit.create({
      data: {
        name: name.trim(),
        symbol: symbol.trim(),
        type,
        conversionFactor: parsedConversionFactor,
      },
    });

    return res.status(201).json({
      message: "Unit created successfully",
      unit,
    });
  } catch (error) {
    console.error("Create unit error:", error);

    if (error.code === "P2002") {
      return res.status(409).json({
        message: "Unit name or symbol already exists",
      });
    }

    return res.status(500).json({
      message: "Failed to create unit",
    });
  }
};

// ========================================
// GET ALL UNITS
// GET /api/units
// ========================================
const getAllUnits = async (req, res) => {
  try {
    const units = await prisma.unit.findMany({
      orderBy: {
        id: "asc",
      },
    });

    return res.status(200).json({
      count: units.length,
      units,
    });
  } catch (error) {
    console.error("Get units error:", error);

    return res.status(500).json({
      message: "Failed to fetch units",
    });
  }
};

// ========================================
// GET UNIT BY ID
// GET /api/units/:id
// ========================================
const getUnitById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid unit ID",
      });
    }

    const unit = await prisma.unit.findUnique({
      where: { id },
      include: {
        ingredients: true,
        recipes: true,
        purchaseItems: true,
      },
    });

    if (!unit) {
      return res.status(404).json({
        message: "Unit not found",
      });
    }

    return res.status(200).json({
      unit,
    });
  } catch (error) {
    console.error("Get unit error:", error);

    return res.status(500).json({
      message: "Failed to fetch unit",
    });
  }
};

// ========================================
// UPDATE UNIT
// PUT /api/units/:id
// ========================================
const updateUnit = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const { name, symbol, type, conversionFactor } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid unit ID",
      });
    }

    const existingUnit = await prisma.unit.findUnique({
      where: { id },
    });

    if (!existingUnit) {
      return res.status(404).json({
        message: "Unit not found",
      });
    }

    const data = {};

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          message: "Unit name cannot be empty",
        });
      }

      data.name = name.trim();
    }

    if (symbol !== undefined) {
      if (typeof symbol !== "string" || !symbol.trim()) {
        return res.status(400).json({
          message: "Unit symbol cannot be empty",
        });
      }

      data.symbol = symbol.trim();
    }

    if (type !== undefined) {
      const validTypes = ["WEIGHT", "VOLUME", "COUNT"];

      if (!validTypes.includes(type)) {
        return res.status(400).json({
          message: "Invalid unit type",
        });
      }

      data.type = type;
    }

    if (conversionFactor !== undefined) {
      const parsedFactor = Number(conversionFactor);

      if (!Number.isFinite(parsedFactor) || parsedFactor <= 0) {
        return res.status(400).json({
          message: "Conversion factor must be a positive number",
        });
      }

      data.conversionFactor = parsedFactor;
    }

    const updatedUnit = await prisma.unit.update({
      where: { id },
      data,
    });

    return res.status(200).json({
      message: "Unit updated successfully",
      unit: updatedUnit,
    });
  } catch (error) {
    console.error("Update unit error:", error);

    if (error.code === "P2002") {
      return res.status(409).json({
        message: "Unit name or symbol already exists",
      });
    }

    return res.status(500).json({
      message: "Failed to update unit",
    });
  }
};

// ========================================
// DELETE UNIT
// DELETE /api/units/:id
// ========================================
const deleteUnit = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid unit ID",
      });
    }

    const unit = await prisma.unit.findUnique({
      where: { id },
      include: {
        ingredients: true,
        recipes: true,
        purchaseItems: true,
      },
    });

    if (!unit) {
      return res.status(404).json({
        message: "Unit not found",
      });
    }

    if (
      unit.ingredients.length > 0 ||
      unit.recipes.length > 0 ||
      unit.purchaseItems.length > 0
    ) {
      return res.status(409).json({
        message: "Cannot delete a unit that is being used by ingredients, recipes or purchases",
      });
    }

    await prisma.unit.delete({
      where: { id },
    });

    return res.status(200).json({
      message: "Unit deleted successfully",
    });
  } catch (error) {
    console.error("Delete unit error:", error);

    return res.status(500).json({
      message: "Failed to delete unit",
    });
  }
};

// ========================================
// EXPORT CONTROLLERS
// ========================================
module.exports = {
  createUnit,
  getAllUnits,
  getUnitById,
  updateUnit,
  deleteUnit,
};
