const prisma = require("../lib/prisma");

const recalculateOrderTotals = async (tx, orderId) => {
  const orderItems = await tx.orderItem.findMany({
    where: {
      orderId,
    },
    select: {
      subtotal: true,
    },
  });

  // Calculate monetary values in cents.
  const subtotalCents = orderItems.reduce(
    (sum, item) => {
      return sum + Math.round(Number(item.subtotal) * 100);
    },
    0
  );

  const order = await tx.order.findUnique({
    where: {
      id: orderId,
    },
  });

  if (!order) {
    throw new Error("Order not found");
  }

  const discountCents = Math.round(Number(order.discount) * 100);
  const taxCents = Math.round(Number(order.tax) * 100);

  const totalCents = subtotalCents - discountCents + taxCents;

  if (totalCents < 0) {
    throw new Error("Order total cannot be negative");
  }

  return tx.order.update({
    where: {
      id: orderId,
    },
    data: {
      subtotal: subtotalCents / 100,
      total: totalCents / 100,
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
    const { orderId, menuItemId, quantity, notes } = req.body;

    const parsedOrderId = Number(orderId);
    const parsedMenuItemId = Number(menuItemId);
    const parsedQuantity = Number(quantity);

    if (
      !Number.isInteger(parsedOrderId) ||
      parsedOrderId <= 0 ||
      !Number.isInteger(parsedMenuItemId) ||
      parsedMenuItemId <= 0
    ) {
      return res.status(400).json({
        message: "Valid orderId and menuItemId are required",
      });
    }

    if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
      return res.status(400).json({
        message: "Quantity must be a positive number",
      });
    }
  

    const newOrderItem = await prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: parsedOrderId },
        });

        if (!order) {
          throw new Error("Order not found");
        }
          if (order.inventoryDeducted || order.status === "SERVED") {
      const error = new Error(
     "Cannot modify order items after inventory has been deducted"
         );
        error.statusCode = 400;
         throw error;
     }
        if (["COMPLETED", "CANCELLED"].includes(order.status)) {
          throw new Error("Cannot modify a completed or cancelled order");
        }

        const menuItem = await tx.menuItem.findUnique({
          where: { id: parsedMenuItemId },
        });

        if (!menuItem) {
          throw new Error("Menu item not found");
        }

        if (!menuItem.isAvailable) {
          throw new Error("This menu item is currently unavailable");
        }

        const unitPriceCents = Math.round(
          Number(menuItem.price) * 100
        );

        const subtotalCents = Math.round(
          unitPriceCents * parsedQuantity
        );

        const createdItem = await tx.orderItem.create({
          data: {
            orderId: parsedOrderId,
            menuItemId: parsedMenuItemId,
            quantity: parsedQuantity,
            unitPrice: unitPriceCents / 100,
            subtotal: subtotalCents / 100,
            notes,
          },
        });

        await recalculateOrderTotals(tx, parsedOrderId);

        return tx.orderItem.findUnique({
          where: { id: createdItem.id },
          include: {
            menuItem: true,
            order: true,
          },
        });
      },
      {
        isolationLevel: "Serializable",
      }
    );

    return res.status(201).json({
      message: "Order item created successfully",
      orderItem: newOrderItem,
    });
  } catch (error) {
    console.error("Create order item error:", error);

    if (error.code === "P2034") {
      return res.status(409).json({
        message: "Concurrent update detected. Please try again.",
      });
    }

    const statusCode =
      error.message === "Order not found" ||
      error.message === "Menu item not found"
        ? 404
        : error.message.startsWith("Cannot modify") ||
          error.message.includes("unavailable")
        ? 400
        : 500;

    return res.status(statusCode).json({
      message: error.message || "Failed to create order item",
    });
  }
};



// PUT /api/order-items/:id

const updateOrderItem = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { quantity, notes } = req.body;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid order item ID",
      });
    }

    if (
      quantity !== undefined &&
      (!Number.isFinite(Number(quantity)) || Number(quantity) <= 0)
    ) {
      return res.status(400).json({
        message: "Quantity must be a positive number",
      });
    }

    const updatedItem = await prisma.$transaction(
      async (tx) => {
        const existingItem = await tx.orderItem.findUnique({
          where: { id },
        });

        if (!existingItem) {
          throw new Error("Order item not found");
        }

        const order = await tx.order.findUnique({
          where: { id: existingItem.orderId },
        });

        if (!order) {
          throw new Error("Order not found");
        }
        if (orderItem.order.inventoryDeducted || orderItem.order.status === "SERVED") { const error = new Error(
           "Cannot modify order items after inventory has been deducted"
           );
           error.statusCode = 400;
           throw error;
         }

        if (["COMPLETED", "CANCELLED"].includes(order.status)) {
          throw new Error("Cannot modify a completed or cancelled order");
        }

        const newQuantity =
          quantity !== undefined
            ? Number(quantity)
            : Number(existingItem.quantity);

        const unitPriceCents = Math.round(
          Number(existingItem.unitPrice) * 100
        );

        const subtotalCents = Math.round(
          unitPriceCents * newQuantity
        );

        const updated = await tx.orderItem.update({
          where: { id },
          data: {
            quantity: newQuantity,
            subtotal: subtotalCents / 100,
            ...(notes !== undefined ? { notes } : {}),
          },
        });

        await recalculateOrderTotals(tx, existingItem.orderId);

        return tx.orderItem.findUnique({
          where: { id: updated.id },
          include: {
            menuItem: true,
            order: true,
          },
        });

  
      },
      {
        isolationLevel: "Serializable",
      }
    );

    return res.status(200).json({
      message: "Order item updated successfully",
      orderItem: updatedItem,
    });
  } catch (error) {
    console.error("Update order item error:", error);

    if (error.code === "P2034") {
      return res.status(409).json({
        message: "Concurrent update detected. Please try again.",
      });
    }

    const statusCode =
      error.message === "Order item not found" ||
      error.message === "Order not found"
        ? 404
        : error.message.startsWith("Cannot modify")
        ? 400
        : 500;

    return res.status(statusCode).json({
      message: error.message || "Failed to update order item",
    });
  }
};


// DELETE /api/order-items/:id

const deleteOrderItem = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid order item ID",
      });
    }

    await prisma.$transaction(
      async (tx) => {
        const existingItem = await tx.orderItem.findUnique({
          where: { id },
        });

        if (!existingItem) {
          throw new Error("Order item not found");
        }

        const order = await tx.order.findUnique({
          where: { id: existingItem.orderId },
        });

        if (!order) {
          throw new Error("Order not found");
        }
         if (orderItem.order.inventoryDeducted || orderItem.order.status === "SERVED") {
              const error = new Error(
              "Cannot modify order items after inventory has been deducted"
             );
              error.statusCode = 400;
              throw error;
           }

        if (["COMPLETED", "CANCELLED"].includes(order.status)) {
          throw new Error("Cannot modify a completed or cancelled order");
        }

        await tx.orderItem.delete({
          where: { id },
        });

        await recalculateOrderTotals(tx, existingItem.orderId);
      },

      
      {
        isolationLevel: "Serializable",
      }
    );
   

    return res.status(200).json({
      message: "Order item deleted successfully",
    });
  } catch (error) {
    console.error("Delete order item error:", error);

    if (error.code === "P2034") {
      return res.status(409).json({
        message: "Concurrent update detected. Please try again.",
      });
    }

    const statusCode =
      error.message === "Order item not found" ||
      error.message === "Order not found"
        ? 404
        : error.message.startsWith("Cannot modify")
        ? 400
        : 500;

    return res.status(statusCode).json({
      message: error.message || "Failed to delete order item",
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