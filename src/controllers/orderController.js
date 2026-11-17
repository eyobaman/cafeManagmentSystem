const prisma = require("../lib/prisma");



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
const createOrder = async (req, res) => {
  try {
    const {
      orderNumber,
      orderType,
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


    if (!userId) {
      return res.status(400).json({
        message: "User ID is required",
      });
    }

    const order = await prisma.order.create({
      data: {
        orderNumber,
        orderType: orderType || "DINE_IN",
        customerName,
        notes,

        subtotal: 0, // Initialize subtotal to 0, will be updated when order items are added
        discount: discount ?? 0,
        tax: tax ?? 0,
        total: 0, // Initialize total to 0, will be updated when order items are added

        userId: Number(userId),

        tableId:
          tableId !== undefined && tableId !== null
            ? Number(tableId)
            : undefined,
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

    res.status(201).json(order);
  } catch (error) {
    console.error("CREATE ORDER ERROR:", error);

    res.status(500).json({
      message: "Failed to create order",
      error: error.message,
    });
  }
};

// PUT /api/orders/:id
const updateOrder = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const {
      orderType,
      status,
      customerName,
      notes,
      subtotal,
      discount,
      tax,
      total,
      tableId,
    } = req.body;

    const order = await prisma.order.update({
      where: {
        id,
      },
      data: {
        orderType,
        status,
        customerName,
        notes,
        subtotal,
        discount,
        tax,
        total,

        tableId:
          tableId !== undefined && tableId !== null
            ? Number(tableId)
            : undefined,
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

    res.json(order);
  } catch (error) {
    console.error("UPDATE ORDER ERROR:", error);

    res.status(500).json({
      message: "Failed to update order",
      error: error.message,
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