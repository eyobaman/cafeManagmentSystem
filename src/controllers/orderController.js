const prisma = require("../lib/prisma");

const TERMINAL_ORDER_STATUSES = ["COMPLETED", "CANCELLED"];

const isActiveOrder = (status) => {
  return !TERMINAL_ORDER_STATUSES.includes(status);
};



const addPaymentSummary = async (orders) => {
  const orderList = Array.isArray(orders) ? orders : [orders];

  if (orderList.length === 0) {
    return Array.isArray(orders) ? [] : null;
  }

  // Include both PAID and REFUNDED payments.
  // A fully refunded payment must not disappear from financial history.
  const payments = await prisma.payment.findMany({
    where: {
      orderId: {
        in: orderList.map((order) => order.id),
      },
      status: {
        in: ["PAID", "REFUNDED"],
      },
    },
    select: {
      orderId: true,
      amount: true,
      refunds: {
        where: {
          status: "COMPLETED",
        },
        select: {
          amount: true,
        },
      },
    },
  });

  // Calculate net paid amount for each order in cents.
  const paidMap = new Map();

  for (const payment of payments) {
    const paymentCents = Math.round(Number(payment.amount) * 100);

    const refundedCents = payment.refunds.reduce(
      (total, refund) =>
        total + Math.round(Number(refund.amount) * 100),
      0
    );

    const netPaymentCents = paymentCents - refundedCents;

    const currentTotal = paidMap.get(payment.orderId) || 0;

    paidMap.set(
      payment.orderId,
      currentTotal + netPaymentCents
    );
  }

  const result = orderList.map((order) => {
    const orderTotalCents = Math.round(Number(order.total) * 100);
    const totalPaidCents = paidMap.get(order.id) || 0;

    const balanceCents = orderTotalCents - totalPaidCents;

    let paymentStatus;

    if (orderTotalCents <= 0 || totalPaidCents <= 0) {
      paymentStatus = "UNPAID";
    } else if (totalPaidCents < orderTotalCents) {
      paymentStatus = "PARTIALLY_PAID";
    } else if (totalPaidCents === orderTotalCents) {
      paymentStatus = "PAID";
    } else {
      paymentStatus = "OVERPAID";
    }

    return {
      ...order,
      paymentSummary: {
        orderTotal: orderTotalCents / 100,
        totalPaid: totalPaidCents / 100,
        remainingBalance: balanceCents / 100,
        paymentStatus,
      },
    };
  });

  return Array.isArray(orders) ? result : result[0];
};





// GET /api/orders
const getOrders = async (req, res) => {
  try {
    const orders = await prisma.order.findMany({
      include: {
        user: {
       select: {
              id: true,
              name: true,
              email: true,
              role: true,
              isActive: true,
          },
       },
        table: true,
        orderItems: {
          include: {
            menuItem: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const ordersWithPaymentSummary =
    await addPaymentSummary(orders);

    res.json(ordersWithPaymentSummary);
  } catch (error) {
    console.error("GET ORDERS ERROR:", error);

    res.status(500).json({
      message: "Failed to fetch orders",
      error: error.message,
    });
  }
};

// GET /api/orders/:id
const getOrderById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const order = await prisma.order.findUnique({
      where: {
        id,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
          },
        },
        table: true,
        orderItems: {
          include: {
            menuItem: true,
          },
        },
      },
    });

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    const ordersWithPaymentSummary =
    await addPaymentSummary(order);

    res.json(ordersWithPaymentSummary);
  } catch (error) {
    console.error("GET ORDER ERROR:", error);

    res.status(500).json({
      message: "Failed to fetch order",
      error: error.message,
    });
  }
};

// POST /api/orders
// POST /api/orders
const createOrder = async (req, res) => {
  try {
    const {
      orderNumber,
      orderType = "DINE_IN",
      customerName,
      notes,
      discount,
      tax,
      userId,
      tableId,
    } = req.body;

    if (!orderNumber) {
      return res.status(400).json({
        message: "Order number is required",
      });
    }

    if (!userId || !Number.isInteger(Number(userId))) {
      return res.status(400).json({
        message: "A valid User ID is required",
      });
    }

    if (!["DINE_IN", "TAKEAWAY"].includes(orderType)) {
      return res.status(400).json({
        message: "Invalid order type",
      });
    }

    const parsedTableId =
      tableId !== undefined && tableId !== null
        ? Number(tableId)
        : null;

    if (
      orderType === "DINE_IN" &&
      (!Number.isInteger(parsedTableId) || parsedTableId <= 0)
    ) {
      return res.status(400).json({
        message: "A table is required for dine-in orders",
      });
    }

    if (orderType === "TAKEAWAY" && parsedTableId !== null) {
      return res.status(400).json({
        message: "Takeaway orders cannot have a table",
      });
    }

    const order = await prisma.$transaction(
      async (tx) => {
        // Check that the user exists and is active.
        const user = await tx.user.findUnique({
          where: { id: Number(userId) },
        });

        if (!user || !user.isActive) {
          const error = new Error("User not found or inactive");
          error.statusCode = 400;
          throw error;
        }

        // Check and occupy the table for dine-in orders.
        if (orderType === "DINE_IN") {
          const table = await tx.cafeTable.findUnique({
            where: { id: parsedTableId },
          });

          if (!table) {
            const error = new Error("Table not found");
            error.statusCode = 404;
            throw error;
          }

          const existingOrder = await tx.order.count({
            where: {
              tableId: parsedTableId,
              status: {
                notIn: TERMINAL_ORDER_STATUSES,
              },
            },
          });

          if (table.status !== "AVAILABLE" || existingOrder > 0) {
            const error = new Error(
              "This table is not available"
            );
            error.statusCode = 409;
            throw error;
          }
        }

        const newOrder = await tx.order.create({
          data: {
            orderNumber,
            orderType,
            customerName,
            notes,
            subtotal: 0,
            discount: discount ?? 0,
            tax: tax ?? 0,
            total: 0,
            userId: Number(userId),
            tableId: parsedTableId,
          },
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
                isActive: true,
              },
            },
            table: true,
            orderItems: true,
          },
        });

       if (orderType === "DINE_IN") {
  await tx.cafeTable.update({
    where: { id: parsedTableId },
    data: { status: "OCCUPIED" },
  });
}

// Fetch the order again so the response contains
// the updated table status.
const updatedOrder = await tx.order.findUnique({
  where: { id: newOrder.id },
  include: {
    user: {
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    },
    table: true,
    orderItems: true,
  },
});

return updatedOrder;
      },
      {
        isolationLevel: "Serializable",
      }
    );

    res.status(201).json(order);
  } catch (error) {
    console.error("CREATE ORDER ERROR:", error);

    res.status(error.statusCode || (error.code === "P2034" ? 409 : 500)).json({
      message:
        error.code === "P2034"
          ? "Concurrent update detected. Please try again."
          : error.message || "Failed to create order",
    });
  }
};


const deductOrderInventory = async (tx, order, userId) => {
  // Get all order items and their recipes.
  const orderItems = await tx.orderItem.findMany({
    where: { orderId: order.id },
    include: {
      menuItem: {
        include: {
          recipes: {
            include: {
              ingredient: {
                include: {
                  stockUnit: true,
                },
              },
              unit: true,
            },
          },
        },
      },
    },
  });

  if (orderItems.length === 0) {
    const error = new Error(
      "Cannot serve an order without order items"
    );
    error.statusCode = 400;
    throw error;
  }

  // Aggregate ingredient requirements.
  // This prevents duplicate ingredients from being deducted separately.
  const requiredIngredients = new Map();

  for (const orderItem of orderItems) {
    const recipes = orderItem.menuItem.recipes;

    if (!recipes || recipes.length === 0) {
      const error = new Error(
        `No recipe configured for menu item: ${orderItem.menuItem.name}`
      );
      error.statusCode = 400;
      throw error;
    }

    for (const recipe of recipes) {
      const ingredient = recipe.ingredient;

      if (!ingredient.isActive) {
        const error = new Error(
          `Ingredient ${ingredient.name} is inactive`
        );
        error.statusCode = 400;
        throw error;
      }

      // Convert recipe quantity into the ingredient's stock unit.
      const conversionFactor =
        Number(recipe.unit.conversionFactor) /
        Number(ingredient.stockUnit.conversionFactor);

      const requiredQuantity =
        Number(recipe.quantity) *
        conversionFactor *
        Number(orderItem.quantity);

      if (!Number.isFinite(requiredQuantity) || requiredQuantity <= 0) {
        const error = new Error(
          `Invalid recipe quantity for ${ingredient.name}`
        );
        error.statusCode = 400;
        throw error;
      }

      const previous =
        requiredIngredients.get(ingredient.id) || {
          ingredientId: ingredient.id,
          name: ingredient.name,
          quantity: 0,
        };

      previous.quantity += requiredQuantity;

      requiredIngredients.set(ingredient.id, previous);
    }
  }

  // Round requirements to three decimal places.
  for (const item of requiredIngredients.values()) {
    item.quantity = Math.round(item.quantity * 1000) / 1000;
  }

  // Check stock availability for every ingredient before deducting.
  const ingredients = await tx.ingredient.findMany({
    where: {
      id: {
        in: [...requiredIngredients.keys()],
      },
    },
  });

  const ingredientMap = new Map(
    ingredients.map((ingredient) => [
      ingredient.id,
      ingredient,
    ])
  );

  for (const required of requiredIngredients.values()) {
    const ingredient = ingredientMap.get(required.ingredientId);

    if (!ingredient || !ingredient.isActive) {
      const error = new Error(
        `Ingredient ${required.name} is unavailable`
      );
      error.statusCode = 400;
      throw error;
    }

    const available = Number(ingredient.quantity);

    if (available < required.quantity) {
      const error = new Error(
        `Insufficient stock for ${ingredient.name}. Available: ${available}, Required: ${required.quantity}`
      );
      error.statusCode = 400;
      throw error;
    }
  }

  // Deduct stock and record SALE movements.
  for (const required of requiredIngredients.values()) {
    const ingredient = ingredientMap.get(required.ingredientId);

    const newQuantity =
      Math.round(
        (Number(ingredient.quantity) - required.quantity) * 1000
      ) / 1000;

    await tx.ingredient.update({
      where: { id: ingredient.id },
      data: {
        quantity: newQuantity,
      },
    });

    await tx.stockMovement.create({
      data: {
        type: "SALE",
        quantity: required.quantity,
        unitCost: ingredient.costPerUnit,
        reference: order.orderNumber,
        notes: `Ingredient consumption for order ${order.orderNumber}`,
        ingredientId: ingredient.id,
        userId,
      },
    });
  }
};


// PUT /api/orders/:id

const updateOrder = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid order ID",
      });
    }

    const {
      orderType,
      status,
      customerName,
      notes,
      subtotal,
      discount,
      tax,
      total,
    } = req.body;

    const order = await prisma.$transaction(
      async (tx) => {
        const existingOrder = await tx.order.findUnique({
          where: { id },
        });

        if (!existingOrder) {
          const error = new Error("Order not found");
          error.statusCode = 404;
          throw error;
        }

        const nextOrderType = orderType ?? existingOrder.orderType;
        const nextStatus = status ?? existingOrder.status;

        let nextTableId = existingOrder.tableId;

        if (Object.prototype.hasOwnProperty.call(req.body, "tableId")) {
          nextTableId =
            req.body.tableId === null
              ? null
              : Number(req.body.tableId);
        }

        if (!["DINE_IN", "TAKEAWAY"].includes(nextOrderType)) {
          const error = new Error("Invalid order type");
          error.statusCode = 400;
          throw error;
        }

        if (nextOrderType === "TAKEAWAY") {
          nextTableId = null;
        }

        const terminal = TERMINAL_ORDER_STATUSES.includes(nextStatus);

const deductOrderInventory = async (tx, order, userId) => {
  // Get all order items and their recipes.
  const orderItems = await tx.orderItem.findMany({
    where: { orderId: order.id },
    include: {
      menuItem: {
        include: {
          recipes: {
            include: {
              ingredient: {
                include: {
                  stockUnit: true,
                },
              },
              unit: true,
            },
          },
        },
      },
    },
  });

  if (orderItems.length === 0) {
    const error = new Error(
      "Cannot serve an order without order items"
    );
    error.statusCode = 400;
    throw error;
  }

  // Aggregate ingredient requirements.
  // This prevents duplicate ingredients from being deducted separately.
  const requiredIngredients = new Map();

  for (const orderItem of orderItems) {
    const recipes = orderItem.menuItem.recipes;

    if (!recipes || recipes.length === 0) {
      const error = new Error(
        `No recipe configured for menu item: ${orderItem.menuItem.name}`
      );
      error.statusCode = 400;
      throw error;
    }

    for (const recipe of recipes) {
      const ingredient = recipe.ingredient;

      if (!ingredient.isActive) {
        const error = new Error(
          `Ingredient ${ingredient.name} is inactive`
        );
        error.statusCode = 400;
        throw error;
      }

      // Convert recipe quantity into the ingredient's stock unit.
      const conversionFactor =
        Number(recipe.unit.conversionFactor) /
        Number(ingredient.stockUnit.conversionFactor);

      const requiredQuantity =
        Number(recipe.quantity) *
        conversionFactor *
        Number(orderItem.quantity);

      if (!Number.isFinite(requiredQuantity) || requiredQuantity <= 0) {
        const error = new Error(
          `Invalid recipe quantity for ${ingredient.name}`
        );
        error.statusCode = 400;
        throw error;
      }

      const previous =
        requiredIngredients.get(ingredient.id) || {
          ingredientId: ingredient.id,
          name: ingredient.name,
          quantity: 0,
        };

      previous.quantity += requiredQuantity;

      requiredIngredients.set(ingredient.id, previous);
    }
  }

  // Round requirements to three decimal places.
  for (const item of requiredIngredients.values()) {
    item.quantity = Math.round(item.quantity * 1000) / 1000;
  }

  // Check stock availability for every ingredient before deducting.
  const ingredients = await tx.ingredient.findMany({
    where: {
      id: {
        in: [...requiredIngredients.keys()],
      },
    },
  });

  const ingredientMap = new Map(
    ingredients.map((ingredient) => [
      ingredient.id,
      ingredient,
    ])
  );

  for (const required of requiredIngredients.values()) {
    const ingredient = ingredientMap.get(required.ingredientId);

    if (!ingredient || !ingredient.isActive) {
      const error = new Error(
        `Ingredient ${required.name} is unavailable`
      );
      error.statusCode = 400;
      throw error;
    }

    const available = Number(ingredient.quantity);

    if (available < required.quantity) {
      const error = new Error(
        `Insufficient stock for ${ingredient.name}. Available: ${available}, Required: ${required.quantity}`
      );
      error.statusCode = 400;
      throw error;
    }
  }

  // Deduct stock and record SALE movements.
  for (const required of requiredIngredients.values()) {
    const ingredient = ingredientMap.get(required.ingredientId);

    const newQuantity =
      Math.round(
        (Number(ingredient.quantity) - required.quantity) * 1000
      ) / 1000;

    await tx.ingredient.update({
      where: { id: ingredient.id },
      data: {
        quantity: newQuantity,
      },
    });

    await tx.stockMovement.create({
      data: {
        type: "SALE",
        quantity: required.quantity,
        unitCost: ingredient.costPerUnit,
        reference: order.orderNumber,
        notes: `Ingredient consumption for order ${order.orderNumber}`,
        ingredientId: ingredient.id,
        userId,
      },
    });
  }
};


        if (
          nextOrderType === "DINE_IN" &&
          !terminal &&
          (!Number.isInteger(nextTableId) || nextTableId <= 0)
        ) {
          const error = new Error(
            "An active dine-in order must have a table"
          );
          error.statusCode = 400;
          throw error;
        }

        // Check the new table if this order will be active dine-in.
        if (nextOrderType === "DINE_IN" && !terminal) {
          const table = await tx.cafeTable.findUnique({
            where: { id: nextTableId },
          });

          if (!table) {
            const error = new Error("Table not found");
            error.statusCode = 404;
            throw error;
          }

          const otherActiveOrders = await tx.order.count({
            where: {
              tableId: nextTableId,
              id: { not: id },
              status: {
                notIn: TERMINAL_ORDER_STATUSES,
              },
            },
          });

          const sameTable = existingOrder.tableId === nextTableId;
          const wasActive = isActiveOrder(existingOrder.status);

          const tableAlreadyBelongsToThisOrder =
            sameTable &&
            wasActive &&
            table.status === "OCCUPIED";

          if (
            otherActiveOrders > 0 ||
            (
              table.status !== "AVAILABLE" &&
              !tableAlreadyBelongsToThisOrder
            )
          ) {
            const error = new Error(
              "The selected table is not available"
            );
            error.statusCode = 409;
            throw error;
          }
        }

        const updatedOrder = await tx.order.update({
          where: { id },
          data: {
                 orderType: nextOrderType,
                 status: nextStatus,
                 customerName,
                 notes,
                 subtotal,
                 discount,
                 tax,
                 total,
                 tableId: nextTableId,

                  ...(shouldDeductInventory && {
                   inventoryDeducted: true,
           }),
},
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
                isActive: true,
              },
            },
            table: true,
            orderItems: true,
          },
        });

        // Release the previous table when necessary.
        const oldTableMustBeReleased =
          existingOrder.tableId !== null &&
          (
            existingOrder.tableId !== nextTableId ||
            terminal
          );

        if (oldTableMustBeReleased) {
          const remainingOrders = await tx.order.count({
            where: {
              tableId: existingOrder.tableId,
              id: { not: id },
              status: {
                notIn: TERMINAL_ORDER_STATUSES,
              },
            },
          });

          if (remainingOrders === 0) {
            await tx.cafeTable.updateMany({
              where: {
                id: existingOrder.tableId,
                status: "OCCUPIED",
              },
              data: {
                status: "AVAILABLE",
              },
            });
          }
        }

        // Occupy the new table for an active dine-in order.
        if (nextOrderType === "DINE_IN" && !terminal) {
          await tx.cafeTable.update({
            where: { id: nextTableId },
            data: { status: "OCCUPIED" },
          });
        }

        return updatedOrder;
      },
      {
        isolationLevel: "Serializable",
      }
    );

    res.json(order);
  } catch (error) {
    console.error("UPDATE ORDER ERROR:", error);

    res.status(error.statusCode || (error.code === "P2034" ? 409 : 500)).json({
      message:
        error.code === "P2034"
          ? "Concurrent update detected. Please try again."
          : error.message || "Failed to update order",
    });
  }
};

// DELETE /api/orders/:id
const deleteOrder = async (req, res) => {
  try {
    const id = Number(req.params.id);

    await prisma.order.delete({
      where: {
        id,
      },
    });

    res.json({
      message: "Order deleted successfully",
    });
  } catch (error) {
    console.error("DELETE ORDER ERROR:", error);

    res.status(500).json({
      message: "Failed to delete order",
      error: error.message,
    });
  }
};

module.exports = {
  getOrders,
  getOrderById,
  createOrder,
  updateOrder,
  deleteOrder,
};