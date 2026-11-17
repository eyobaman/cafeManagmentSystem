const prisma = require("../lib/prisma");

const {
  createRefund,
  completeRefund,
  failRefund,
} = require("../services/refundService");

// ======================================
// 1. GET ALL REFUNDS
// ======================================

const getRefunds = async (req, res) => {
  try {
    const { status, paymentId } = req.query;

    const where = {};

    if (status) {
      const validStatuses = ["PENDING", "COMPLETED", "FAILED"];

      if (!validStatuses.includes(status)) {
        return res.status(400).json({
          message: "Invalid refund status",
        });
      }

      where.status = status;
    }

    if (paymentId !== undefined) {
      const parsedPaymentId = Number(paymentId);

      if (
        !Number.isInteger(parsedPaymentId) ||
        parsedPaymentId <= 0
      ) {
        return res.status(400).json({
          message: "Invalid payment ID",
        });
      }

      where.paymentId = parsedPaymentId;
    }

    const refunds = await prisma.refund.findMany({
      where,
      include: {
        payment: true,
        requestedBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
        processedBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return res.json({
      count: refunds.length,
      refunds,
    });
  } catch (error) {
    console.error("GET REFUNDS ERROR:", error);

    return res.status(500).json({
      message: "Failed to retrieve refunds",
    });
  }
};

// ======================================
// 2. GET REFUND BY ID
// ======================================

const getRefundById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid refund ID",
      });
    }

    const refund = await prisma.refund.findUnique({
      where: { id },
      include: {
        payment: {
          include: {
            order: true,
          },
        },
        requestedBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
        processedBy: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
      },
    });

    if (!refund) {
      return res.status(404).json({
        message: "Refund not found",
      });
    }

    return res.json({ refund });
  } catch (error) {
    console.error("GET REFUND ERROR:", error);

    return res.status(500).json({
      message: "Failed to retrieve refund",
    });
  }
};

// ======================================
// 3. CREATE REFUND REQUEST
// ======================================

const createRefundController = async (req, res) => {
  try {
    const paymentId = Number(req.body.paymentId);

    const refund = await createRefund({
      paymentId,
      amount: req.body.amount,
      reason: req.body.reason,
      requestedById: req.user.id,
    });

    return res.status(201).json({
      message: "Refund request created successfully",
      refund,
    });
  } catch (error) {
    console.error("CREATE REFUND ERROR:", error);

    return res.status(error.statusCode || 500).json({
      message: error.statusCode
        ? error.message
        : "Failed to create refund request",
    });
  }
};

// ======================================
// 4. COMPLETE REFUND
// ======================================

const completeRefundController = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const result = await completeRefund(id, req.user.id);

    return res.json({
      message: "Refund completed successfully",
      ...result,
    });
  } catch (error) {
    console.error("COMPLETE REFUND ERROR:", error);

    return res.status(error.statusCode || 500).json({
      message: error.statusCode
        ? error.message
        : "Failed to complete refund",
    });
  }
};

// ======================================
// 5. FAIL REFUND
// ======================================

const failRefundController = async (req, res) => {
  try {
    const id = Number(req.params.id);

    const refund = await failRefund(id, req.user.id);

    return res.json({
      message: "Refund marked as failed",
      refund,
    });
  } catch (error) {
    console.error("FAIL REFUND ERROR:", error);

    return res.status(error.statusCode || 500).json({
      message: error.statusCode
        ? error.message
        : "Failed to mark refund as failed",
    });
  }
};

module.exports = {
  getRefunds,
  getRefundById,
  createRefundController,
  completeRefundController,
  failRefundController,
};