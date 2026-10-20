const prisma = require("../lib/prisma");

// GET all payments
const getPayments = async (req, res) => {
  try {
    const payments = await prisma.payment.findMany({
      include: {
        order: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    res.json(payments);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Failed to fetch payments",
      error: error.message,
    });
  }
};

// GET payment by ID
const getPaymentById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        order: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
          },
        },
      },
    });

    if (!payment) {
      return res.status(404).json({
        message: "Payment not found",
      });
    }

    res.json(payment);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Failed to fetch payment",
      error: error.message,
    });
  }
};


// CREATE payment

const createPayment = async (req, res) => {
  try {
    const {
      amount,
      method,
      status,
      transactionReference,
      orderId,
      userId,
    } = req.body;

    // 1. Validate required fields
    if (
      amount === undefined ||
      !method ||
      orderId === undefined ||
      userId === undefined
    ) {
      return res.status(400).json({
        message:
          "amount, method, orderId and userId are required",
      });
    }

    const paymentAmount = Number(amount);
    const orderIdNumber = Number(orderId);
    const userIdNumber = Number(userId);
    if (status && status !== "PENDING") {
         return res.status(400).json({
        message:
          "New payments must start as PENDING. Confirm payment through the authorized payment workflow.",
     });
    }

const paymentStatus = "PENDING";
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      return res.status(400).json({
        message: "Payment amount must be a positive number",
      });
    }

    if (
      !Number.isInteger(orderIdNumber) ||
      orderIdNumber <= 0 ||
      !Number.isInteger(userIdNumber) ||
      userIdNumber <= 0
    ) {
      return res.status(400).json({
        message: "orderId and userId must be positive integers",
      });
    }

    if (!["CASH", "CARD", "TELEBIRR", "BANK_TRANSFER"].includes(method)) {
      return res.status(400).json({
        message: "Invalid payment method",
      });
    }

    if (!["PENDING", "PAID", "REFUNDED", "FAILED"].includes(paymentStatus)) {
      return res.status(400).json({
        message: "Invalid payment status",
      });
    }

    // 2. Validate the order, user and remaining balance
    // inside one database transaction.
    const payment = await prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: orderIdNumber },
        });

        if (!order) {
          const error = new Error("Order not found");
          error.statusCode = 404;
          throw error;
        }

        const user = await tx.user.findUnique({
          where: { id: userIdNumber },
        });

        if (!user) {
          const error = new Error("User not found");
          error.statusCode = 404;
          throw error;
        }

        const paidPayments = await tx.payment.aggregate({
          where: {
            orderId: orderIdNumber,
            status: "PAID",
          },
          _sum: {
            amount: true,
          },
        });

        const alreadyPaid = Number(
          paidPayments._sum.amount || 0
        );

        const orderTotal = Number(order.total);
        const remainingBalance = orderTotal - alreadyPaid;

        if (remainingBalance <= 0) {
          const error = new Error(
            "Order is already fully paid or overpaid"
          );
          error.statusCode = 400;
          error.details = {
            orderTotal,
            alreadyPaid,
            remainingBalance,
          };
          throw error;
        }

        // Only PAID payments reduce the outstanding balance.
        if (
          paymentStatus === "PAID" &&
          paymentAmount > remainingBalance
        ) {
          const error = new Error(
            "Payment exceeds the remaining balance"
          );
          error.statusCode = 400;
          error.details = {
            orderTotal,
            alreadyPaid,
            remainingBalance,
            attemptedPayment: paymentAmount,
          };
          throw error;
        }

        return tx.payment.create({
          data: {
            amount: paymentAmount,
            method,
            status: paymentStatus,
            transactionReference:
              transactionReference || null,
            paidAt:
              paymentStatus === "PAID"
                ? new Date()
                : null,
            orderId: orderIdNumber,
            userId: userIdNumber,
          },
          include: {
            order: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
                isActive: true,
              },
            },
          },
        });
      },
      {
        isolationLevel: "Serializable",
      }
    );

    return res.status(201).json(payment);
  } catch (error) {
    console.error("CREATE PAYMENT ERROR:", error);

    if (error.statusCode) {
      return res.status(error.statusCode).json({
        message: error.message,
        ...(error.details || {}),
      });
    }

    return res.status(500).json({
      message: "Failed to create payment",
      error: error.message,
    });
  }
};


// UPDATE payment
const updatePayment = async (req, res) => {
  try {
    const id = Number(req.params.id);

   const {
      amount,
      method,
      status,
      transactionReference,
    } = req.body;

  
    const existingPayment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!existingPayment) {
      return res.status(404).json({
        message: "Payment not found",
      });
    }

    const payment = await prisma.payment.update({
      where: { id },
      data: {
        method:
            method !== undefined
            ? method
            : existingPayment.method,

        transactionReference:
          transactionReference !== undefined
            ? transactionReference
            : existingPayment.transactionReference,
      },
      include: {
        order: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
          },
        },
      },
    });

    res.json(payment);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Failed to update payment",
      error: error.message,
    });
  }
};

// DELETE payment
const deletePayment = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const existingPayment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!existingPayment) {
      return res.status(404).json({
        message: "Payment not found",
      });
    }

    await prisma.payment.delete({
      where: { id },
    });

    res.json({
      message: "Payment deleted successfully",
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      message: "Failed to delete payment",
      error: error.message,
    });
  }
};

module.exports = {
  getPayments,
  getPaymentById,
  createPayment,
  updatePayment,
  deletePayment,
};