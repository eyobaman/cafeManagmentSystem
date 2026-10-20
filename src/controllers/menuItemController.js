const prisma = require("../lib/prisma");

// GET /api/menu-items
const getMenuItems = async (req, res) => {
  try {
    const menuItems = await prisma.menuItem.findMany({
      include: {
        category: true,
      },
      orderBy: {
        name: "asc",
      },
    });

    res.json(menuItems);
  } catch (error) {
    console.error("GET MENU ITEMS ERROR:", error);

    res.status(500).json({
      message: "Failed to fetch menu items",
      error: error.message,
    });
  }
};

// GET /api/menu-items/:id
const getMenuItemById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const menuItem = await prisma.menuItem.findUnique({
      where: {
        id,
      },
      include: {
        category: true,
      },
    });

    if (!menuItem) {
      return res.status(404).json({
        message: "Menu item not found",
      });
    }

    res.json(menuItem);
  } catch (error) {
    console.error("GET MENU ITEM ERROR:", error);

    res.status(500).json({
      message: "Failed to fetch menu item",
      error: error.message,
    });
  }
};

// POST /api/menu-items
const createMenuItem = async (req, res) => {
  try {
    const {
      name,
      description,
      price,
      categoryId,
      isAvailable,
    } = req.body;

    if (!name) {
      return res.status(400).json({
        message: "Menu item name is required",
      });
    }

    if (price === undefined) {
      return res.status(400).json({
        message: "Menu item price is required",
      });
    }

    if (!categoryId) {
      return res.status(400).json({
        message: "Category ID is required",
      });
    }

    const menuItem = await prisma.menuItem.create({
      data: {
        name,
        description,
        price,
        categoryId: Number(categoryId),
        isAvailable: isAvailable ?? true,
      },
      include: {
        category: true,
      },
    });

    res.status(201).json(menuItem);
  } catch (error) {
    console.error("CREATE MENU ITEM ERROR:", error);

    res.status(500).json({
      message: "Failed to create menu item",
      error: error.message,
    });
  }
};

// PUT /api/menu-items/:id
const updateMenuItem = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const {
      name,
      description,
      price,
      categoryId,
      isAvailable,
    } = req.body;

    const menuItem = await prisma.menuItem.update({
      where: {
        id,
      },
      data: {
        name,
        description,
        price,
        categoryId:
          categoryId !== undefined ? Number(categoryId) : undefined,
        isAvailable,
      },
      include: {
        category: true,
      },
    });

    res.json(menuItem);
  } catch (error) {
    console.error("UPDATE MENU ITEM ERROR:", error);

    res.status(500).json({
      message: "Failed to update menu item",
      error: error.message,
    });
  }
};

// DELETE /api/menu-items/:id
const deleteMenuItem = async (req, res) => {
  try {
    const id = Number(req.params.id);

    await prisma.menuItem.delete({
      where: {
        id,
      },
    });

    res.json({
      message: "Menu item deleted successfully",
    });
  } catch (error) {
    console.error("DELETE MENU ITEM ERROR:", error);

    res.status(500).json({
      message: "Failed to delete menu item",
      error: error.message,
    });
  }
};

module.exports = {
  getMenuItems,
  getMenuItemById,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
};