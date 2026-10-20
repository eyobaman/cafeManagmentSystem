const prisma = require("../lib/prisma");

const recalculateOrderTotals = async (orderId) => {
  const orderItems = await prisma.orderItem.findMany({
    where: {
      orderId,
    },
  });

  const subtotal = orderItems.reduce((sum, item) => {
    return sum + Number(item.subtotal);
  }, 0);

  const order = await prisma.order.findUnique({
    where: {
      id: orderId,
    },
  });

  if (!order) {
    throw new Error("Order not found");
  }

  const discount = Number(order.discount);
  const tax = Number(order.tax);

  const total = subtotal - discount + tax;

  return prisma.order.update({
    where: {
      id: orderId,
    },
    data: {
      subtotal,
      total,
    },
  });
};

// GET /api/order-items
const getOrderItems = async (req, res) => {
  try {
    const orderItems = await prisma.orderItem.findMany({
      include: {
        order: true,
        menuItem: true,
      },
      orderBy: {
        id: "asc",
      },
    });

    res.json(orderItems);
  } catch (error) {
    console.error("GET ORDER ITEMS ERROR:", error);

    res.status(500).json({
      message: "Failed to fetch order items",
      error: error.message,
    });
  }
};

// GET /api/order-items/:id
const getOrderItemById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const orderItem = await prisma.orderItem.findUnique({
      where: {
        id,
      },
      include: {
        order: true,
        menuItem: true,
      },
    });

    if (!orderItem) {
      return res.status(404).json({
        message: "Order item not found",
      });
    }

    res.json(orderItem);
  } catch (error) {
    console.error("GET ORDER ITEM ERROR:", error);

    res.status(500).json({
      message: "Failed to fetch order item",
      error: error.message,
    });
  }
};


// POST /api/order-items
const createOrderItem = async (req, res) => {
  try {
    const {
      orderId,
      menuItemId,
      quantity,
      notes,
    } = req.body;

    if (!orderId) {
      return res.status(400).json({
        message: "Order ID is required",
      });
    }

    if (!menuItemId) {
      return res.status(400).json({
        message: "Menu item ID is required",
      });
    }

    if (quantity === undefined) {
      return res.status(400).json({
        message: "Quantity is required",
      });
    }

    const itemQuantity = Number(quantity);

    if (!Number.isFinite(itemQuantity) || itemQuantity <= 0) {
      return res.status(400).json({
        message: "Quantity must be a positive number",
      });
    }

    // Get the menu item and its current price
    const menuItem = await prisma.menuItem.findUnique({
      where: {
        id: Number(menuItemId),
      },
    });

    if (!menuItem) {
      return res.status(404).json({
        message: "Menu item not found",
      });
    }

    // Check that the order exists
    const order = await prisma.order.findUnique({
      where: {
        id: Number(orderId),
      },
    });

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    const unitPrice = Number(menuItem.price);
    const subtotal = unitPrice * itemQuantity;

    // Create the order item
    const createdItem = await prisma.orderItem.create({
      data: {
        orderId: Number(orderId),
        menuItemId: Number(menuItemId),
        quantity: itemQuantity,
        unitPrice,
        subtotal,
        notes,
      },
    });

    // Recalculate the parent order's totals
    await recalculateOrderTotals(Number(orderId));

    // Fetch the item again so the response contains updated order totals
    const orderItem = await prisma.orderItem.findUnique({
      where: {
        id: createdItem.id,
      },
      include: {
        menuItem: true,
        order: true,
      },
    });

    return res.status(201).json(orderItem);
  } catch (error) {
    console.error("CREATE ORDER ITEM ERROR:", error);

    return res.status(500).json({
      message: "Failed to create order item",
      error: error.message,
    });
  }
};


// PUT /api/order-items/:id
const updateOrderItem = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const {
      quantity,
      notes,
    } = req.body;

    const existingItem = await prisma.orderItem.findUnique({
      where: {
        id,
      },
    });

    if (!existingItem) {
      return res.status(404).json({
        message: "Order item not found",
      });
    }

    const newQuantity =
      quantity !== undefined
        ? Number(quantity)
        : Number(existingItem.quantity);

    const unitPrice = Number(existingItem.unitPrice);
    const subtotal = unitPrice * newQuantity;

    const orderItem = await prisma.orderItem.update({
      where: {
        id,
      },
      data: {
        quantity: newQuantity,
        subtotal,
        notes,
      },
    
    });
  await recalculateOrderTotals(existingItem.orderId);

const updatedOrderItem = await prisma.orderItem.findUnique({
  where: {
    id,
  },
  include: {
    menuItem: true,
    order: true,
  },
});

return res.json(updatedOrderItem);
  } catch (error) {
    console.error("UPDATE ORDER ITEM ERROR:", error);

    res.status(500).json({
      message: "Failed to update order item",
      error: error.message,
    });
  }
};

// DELETE /api/order-items/:id
const deleteOrderItem = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const existingItem = await prisma.orderItem.findUnique({
      where: {
        id,
      },
    });

    if (!existingItem) {
      return res.status(404).json({
        message: "Order item not found",
      });
    }

    await prisma.orderItem.delete({
      where: {
        id,
      },
    });

    await recalculateOrderTotals(existingItem.orderId);

    res.json({
      message: "Order item deleted successfully",
    });
  } catch (error) {
    console.error("DELETE ORDER ITEM ERROR:", error);

    res.status(500).json({
      message: "Failed to delete order item",
      error: error.message,
    });
  }
};

module.exports = {
  getOrderItems,
  getOrderItemById,
  createOrderItem,
  updateOrderItem,
  deleteOrderItem,
};