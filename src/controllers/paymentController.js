const prisma = require("../lib/prisma");
const {
  confirmPayment, failPayment,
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
       
        // Calculate actual net payments received after refunds.
        const existingPayments = await tx.payment.findMany({
          where: {
            orderId: orderIdNumber,
            status: {
              in: ["PAID", "REFUNDED"],
            },
          },
          select: {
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

        const netPaidCents = existingPayments.reduce(
          (total, payment) => {
            const paymentCents = Math.round(
              Number(payment.amount) * 100
            );

            const refundedCents = payment.refunds.reduce(
              (sum, refund) =>
                sum + Math.round(Number(refund.amount) * 100),
              0
            );

            return total + paymentCents - refundedCents;
          },
          0
        );

        // Pending payments reserve money but are not yet received.
        const pendingPayments = await tx.payment.aggregate({
          where: {
            orderId: orderIdNumber,
            status: "PENDING",
          },
          _sum: {
            amount: true,
          },
        });

        const pendingCents = Math.round(
          Number(pendingPayments._sum.amount || 0) * 100
        );

        const orderTotalCents = Math.round(
          Number(order.total) * 100
        );

        // Net paid + pending reservations.
        const reservedCents = netPaidCents + pendingCents;

        const paymentCents = Math.round(paymentAmount * 100);

        const remainingCents = orderTotalCents - reservedCents;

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

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid payment ID",
      });
    }

    const {
      method,
      transactionReference,
      amount,
      status,
      orderId,
      userId,
    } = req.body;

    // Financial amounts, statuses, and associations must not
    // be changed through this general-purpose endpoint.
    if (
      amount !== undefined ||
      status !== undefined ||
      orderId !== undefined ||
      userId !== undefined
    ) {
      return res.status(400).json({
        message:
          "Amount, status, orderId, and userId cannot be changed through this endpoint",
      });
    }

    const validMethods = [
      "CASH",
      "CARD",
      "TELEBIRR",
      "BANK_TRANSFER",
    ];

    if (method !== undefined && !validMethods.includes(method)) {
      return res.status(400).json({
        message: "Invalid payment method",
      });
    }

    if (
      transactionReference !== undefined &&
      transactionReference !== null &&
      typeof transactionReference !== "string"
    ) {
      return res.status(400).json({
        message: "transactionReference must be a string or null",
      });
    }

    const existingPayment = await prisma.payment.findUnique({
      where: { id },
    });

    if (!existingPayment) {
      return res.status(404).json({
        message: "Payment not found",
      });
    }

    if (existingPayment.status !== "PENDING") {
      return res.status(409).json({
        message:
          "Only pending payments can be edited",
      });
    }

    const payment = await prisma.payment.update({
      where: { id },
      data: {
        ...(method !== undefined && { method }),
        ...(transactionReference !== undefined && {
          transactionReference:
            transactionReference?.trim() || null,
        }),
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

    return res.json({
      message: "Pending payment updated successfully",
      payment,
    });
  } catch (error) {
    console.error("UPDATE PAYMENT ERROR:", error);

    return res.status(500).json({
      message: "Failed to update payment",
    });
  }
};

// DELETE payment

const deletePayment = async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({
      message: "Invalid payment ID",
    });
  }

  const payment = await prisma.payment.findUnique({
    where: { id },
  });

  if (!payment) {
    return res.status(404).json({
      message: "Payment not found",
    });
  }

  if (payment.status === "PENDING") {
    return res.status(409).json({
      message:
        "Pending payments cannot be deleted. Mark the payment as FAILED instead.",
    });
  }

  if (payment.status === "PAID") {
    return res.status(409).json({
      message:
        "Confirmed payments cannot be deleted. Use a refund workflow if money must be returned.",
    });
  }

  return res.status(409).json({
    message:
      "Payment records are retained for financial auditing.",
  });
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

    const result = await confirmPayment(
               paymentId,
                req.user.id
            );

return res.json({
  message: "Payment confirmed successfully",
  payment: result.payment,
  paymentSummary: result.paymentSummary,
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


const failPaymentController = async (req, res) => {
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

    const result = await failPayment(paymentId, req.user.id);

    return res.json({
      message: "Payment marked as failed",
      payment: result.payment,
      paymentSummary: result.paymentSummary,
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

    console.error("FAIL PAYMENT ERROR:", error);

    return res.status(500).json({
      message: "Failed to mark payment as failed",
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
  failPaymentController,
};