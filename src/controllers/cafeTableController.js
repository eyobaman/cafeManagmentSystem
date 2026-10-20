const prisma = require("../lib/prisma");

// GET /api/tables
const getCafeTables = async (req, res) => {
  try {
    const tables = await prisma.cafeTable.findMany({
      orderBy: {
        number: "asc",
      },
    });

    res.json(tables);
  } catch (error) {
    console.error("GET TABLES ERROR:", error);

    res.status(500).json({
      message: "Failed to fetch cafe tables",
      error: error.message,
    });
  }
};

// GET /api/tables/:id
const getCafeTableById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const table = await prisma.cafeTable.findUnique({
      where: {
        id,
      },
    });

    if (!table) {
      return res.status(404).json({
        message: "Cafe table not found",
      });
    }

    res.json(table);
  } catch (error) {
    console.error("GET TABLE ERROR:", error);

    res.status(500).json({
      message: "Failed to fetch cafe table",
      error: error.message,
    });
  }
};

// POST /api/tables
const createCafeTable = async (req, res) => {
  try {
    const { number, capacity, status } = req.body;

    if (number === undefined) {
      return res.status(400).json({
        message: "Table number is required",
      });
    }

    if (capacity === undefined) {
      return res.status(400).json({
        message: "Table capacity is required",
      });
    }

    const table = await prisma.cafeTable.create({
      data: {
        number: Number(number),
        capacity: Number(capacity),
        status: status || "AVAILABLE",
      },
    });

    res.status(201).json(table);
  } catch (error) {
    console.error("CREATE TABLE ERROR:", error);

    res.status(500).json({
      message: "Failed to create cafe table",
      error: error.message,
    });
  }
};

// PUT /api/tables/:id
const updateCafeTable = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const { number, capacity, status } = req.body;

    const table = await prisma.cafeTable.update({
      where: {
        id,
      },
      data: {
        number:
          number !== undefined ? Number(number) : undefined,

        capacity:
          capacity !== undefined ? Number(capacity) : undefined,

        status,
      },
    });

    res.json(table);
  } catch (error) {
    console.error("UPDATE TABLE ERROR:", error);

    res.status(500).json({
      message: "Failed to update cafe table",
      error: error.message,
    });
  }
};

// DELETE /api/tables/:id
const deleteCafeTable = async (req, res) => {
  try {
    const id = Number(req.params.id);

    await prisma.cafeTable.delete({
      where: {
        id,
      },
    });

    res.json({
      message: "Cafe table deleted successfully",
    });
  } catch (error) {
    console.error("DELETE TABLE ERROR:", error);

    res.status(500).json({
      message: "Failed to delete cafe table",
      error: error.message,
    });
  }
};

module.exports = {
  getCafeTables,
  getCafeTableById,
  createCafeTable,
  updateCafeTable,
  deleteCafeTable,
};