const prisma = require("../lib/prisma");
const {
  confirmPayment,
} = require("../services/paymentService");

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
    // The authenticated staff member is the payment handler.
    // Never trust userId supplied by the client.
    if (!req.user || !Number.isInteger(req.user.id)) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    const { amount, method, orderId, transactionReference } =
      req.body;

    // 1. Validate required fields
    if (
      amount === undefined ||
      amount === null ||
      amount === "" ||
      !method ||
      orderId === undefined ||
      orderId === null ||
      orderId === ""
    ) {
      return res.status(400).json({
        message: "amount, method and orderId are required",
      });
    }

    const paymentAmount = Number(amount);
    const orderIdNumber = Number(orderId);

    if (
      !Number.isFinite(paymentAmount) ||
      paymentAmount <= 0 ||
      Math.round(paymentAmount * 100) !== paymentAmount * 100
    ) {
      return res.status(400).json({
        message: "Amount must be positive and have at most two decimal places",
      });
    }

    if (
      !Number.isInteger(orderIdNumber) ||
      orderIdNumber <= 0
    ) {
      return res.status(400).json({
        message: "orderId must be a positive integer",
      });
    }

    const validMethods = [
      "CASH",
      "CARD",
      "TELEBIRR",
      "BANK_TRANSFER",
    ];

    if (!validMethods.includes(method)) {
      return res.status(400).json({
        message: "Invalid payment method",
      });
    }

    // The client cannot choose a status when creating a payment.
    if (req.body.status !== undefined &&
        req.body.status !== "PENDING") {
      return res.status(400).json({
        message: "New payments must start as PENDING",
      });
    }

    // Reject references of the wrong type.
    if (
      transactionReference !== undefined &&
      transactionReference !== null &&
      typeof transactionReference !== "string"
    ) {
      return res.status(400).json({
        message: "transactionReference must be a string",
      });
    }

    // 2. Create a pending payment inside a transaction.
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

        // Only active staff may record payments.
        const user = await tx.user.findUnique({
          where: { id: req.user.id },
          select: {
            id: true,
            isActive: true,
          },
        });

        if (!user || !user.isActive) {
          const error = new Error(
            "Active staff account not found"
          );
          error.statusCode = 403;
          throw error;
        }

        // Count PAID and PENDING amounts to avoid creating
        // multiple pending payments exceeding the order total.
        const reservedPayments = await tx.payment.aggregate({
          where: {
            orderId: orderIdNumber,
            status: {
              in: ["PAID", "PENDING"],
            },
          },
          _sum: {
            amount: true,
          },
        });

        const reservedAmount = Number(
          reservedPayments._sum.amount || 0
        );

        // Compare using cents to avoid floating-point errors.
        const orderTotalCents = Math.round(
          Number(order.total) * 100
        );
        const reservedCents = Math.round(
          reservedAmount * 100
        );
        const paymentCents = Math.round(
          paymentAmount * 100
        );
        const remainingCents =
          orderTotalCents - reservedCents;

        if (remainingCents <= 0) {
          const error = new Error(
            "No remaining balance is available for a new payment"
          );
          error.statusCode = 400;
          throw error;
        }

        if (paymentCents > remainingCents) {
          const error = new Error(
            "Payment exceeds the remaining available balance"
          );
          error.statusCode = 400;
          error.details = {
            orderTotal: orderTotalCents / 100,
            alreadyReserved: reservedCents / 100,
            remainingBalance: remainingCents / 100,
          };
          throw error;
        }

        return tx.payment.create({
          data: {
            amount: paymentCents / 100,
            method,
            status: "PENDING",
            transactionReference:
              transactionReference?.trim() || null,
            paidAt: null,
            orderId: orderIdNumber,
            userId: user.id,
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

    return res.status(201).json({
      message: "Pending payment created successfully",
      payment,
    });
  } catch (error) {
    console.error("CREATE PAYMENT ERROR:", error);

    if (error.statusCode) {
      return res.status(error.statusCode).json({
        message: error.message,
        ...(error.details || {}),
      });
    }

    // PostgreSQL/Prisma serialization conflict.
    // The client can retry the request.
    if (error.code === "P2034") {
      return res.status(409).json({
        message:
          "A concurrent payment operation occurred. Please retry.",
      });
    }

    return res.status(500).json({
      message: "Failed to create payment",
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


const confirmPaymentController = async (req, res) => {
  try {
    const paymentId = Number(req.params.id);

    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return res.status(400).json({
        message: "Invalid payment ID",
      });
    }

    if (!req.user || !Number.isInteger(req.user.id)) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    const payment = await confirmPayment(
      paymentId,
      req.user.id
    );

    return res.json({
      message: "Payment confirmed successfully",
      payment,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        message: error.message,
      });
    }

    if (error.code === "P2034") {
      return res.status(409).json({
        message: "Payment conflict. Please retry.",
      });
    }

    console.error("CONFIRM PAYMENT ERROR:", error);

    return res.status(500).json({
      message: "Failed to confirm payment",
    });
  }
};


module.exports = {
  getPayments,
  getPaymentById,
  createPayment,
  updatePayment,
  deletePayment,
  confirmPaymentController,
};