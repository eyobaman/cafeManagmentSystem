
const prisma = require("../lib/prisma");
const { Prisma } = require("@prisma/client");

// Convert an amount to integer cents to avoid floating-point
// calculation errors when comparing money.
const toCents = (value) => {
  return Math.round(Number(value.toString()) * 100);
};

const toDecimal = (cents) => {
  return new Prisma.Decimal((cents / 100).toFixed(2));
};

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

// Convert Prisma serialization conflicts into HTTP 409 errors.
const handleTransactionError = (error) => {
  if (error.code === "P2034") {
    throw createError(
      "Another financial transaction is in progress. Please try again.",
      409
    );
  }

  throw error;
};

// ======================================
// 1. CREATE REFUND REQUEST
// ======================================

const createRefund = async ({
  paymentId,
  amount,
  reason,
  requestedById,
}) => {
  if (!Number.isInteger(paymentId) || paymentId <= 0) {
    throw createError("Invalid payment ID", 400);
  }

  if (!Number.isInteger(requestedById) || requestedById <= 0) {
    throw createError("Invalid staff user ID", 400);
  }

  if (
    amount === undefined ||
    amount === null ||
    !/^\d+(\.\d{1,2})?$/.test(String(amount).trim()) ||
    !Number.isFinite(Number(amount)) ||
    Number(amount) <= 0
  ) {
    throw createError(
      "Refund amount must be positive and have at most two decimal places",
      400
    );
  }

  if (
    typeof reason !== "string" ||
    reason.trim().length === 0 ||
    reason.trim().length > 500
  ) {
    throw createError(
      "A refund reason is required and must not exceed 500 characters",
      400
    );
  }

  const requestedAmount = Math.round(Number(amount) * 100);

  try {
    return await prisma.$transaction(
      async (tx) => {
        const payment = await tx.payment.findUnique({
          where: { id: paymentId },
        });

        if (!payment) {
          throw createError("Payment not found", 404);
        }

        if (payment.status !== "PAID") {
          throw createError(
            "Only paid payments can be refunded",
            409
          );
        }

        const staff = await tx.user.findUnique({
          where: { id: requestedById },
          select: { id: true, isActive: true },
        });

        if (!staff || !staff.isActive) {
          throw createError("Active staff user not found", 403);
        }

        // Completed and pending refunds both reserve money.
        const existingRefunds = await tx.refund.aggregate({
          where: {
            paymentId,
            status: {
              in: ["PENDING", "COMPLETED"],
            },
          },
          _sum: {
            amount: true,
          },
        });

        const alreadyReserved = existingRefunds._sum.amount
          ? toCents(existingRefunds._sum.amount)
          : 0;

        const originalAmount = toCents(payment.amount);
        const remainingAmount = originalAmount - alreadyReserved;

        if (requestedAmount > remainingAmount) {
          throw createError(
            `Refund exceeds the available amount. Maximum refundable amount is ${(remainingAmount / 100).toFixed(2)}`,
            409
          );
        }

        return await tx.refund.create({
          data: {
            paymentId,
            amount: toDecimal(requestedAmount),
            reason: reason.trim(),
            requestedById,
            status: "PENDING",
          },
          include: {
            payment: true,
            requestedBy: {
              select: {
                id: true,
                name: true,
                role: true,
              },
            },
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  } catch (error) {
    handleTransactionError(error);
  }
};

// ======================================
// 2. COMPLETE REFUND
// ======================================

const completeRefund = async (refundId, processedById) => {
  if (!Number.isInteger(refundId) || refundId <= 0) {
    throw createError("Invalid refund ID", 400);
  }

  if (!Number.isInteger(processedById) || processedById <= 0) {
    throw createError("Invalid staff user ID", 400);
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const refund = await tx.refund.findUnique({
          where: { id: refundId },
          include: { payment: true },
        });

        if (!refund) {
          throw createError("Refund not found", 404);
        }

        if (refund.status !== "PENDING") {
          throw createError(
            "Only pending refunds can be completed",
            409
          );
        }

        if (refund.payment.status !== "PAID") {
          throw createError(
            "The original payment is not eligible for a refund",
            409
          );
        }

        const staff = await tx.user.findUnique({
          where: { id: processedById },
          select: { id: true, isActive: true },
        });

        if (!staff || !staff.isActive) {
          throw createError("Active staff user not found", 403);
        }

        const updatedRefund = await tx.refund.update({
          where: { id: refundId },
          data: {
            status: "COMPLETED",
            processedById,
            processedAt: new Date(),
          },
        });

        // Calculate all completed refunds after this update.
        const completedRefunds = await tx.refund.aggregate({
          where: {
            paymentId: refund.paymentId,
            status: "COMPLETED",
          },
          _sum: {
            amount: true,
          },
        });

        const totalRefunded = completedRefunds._sum.amount
          ? toCents(completedRefunds._sum.amount)
          : 0;

        const originalAmount = toCents(refund.payment.amount);

        if (totalRefunded > originalAmount) {
          throw createError(
            "Total refunds cannot exceed the original payment",
            409
          );
        }

        // A partial refund keeps the original payment PAID.
        // A full refund changes its status to REFUNDED.
        const updatedPayment = await tx.payment.update({
          where: { id: refund.paymentId },
          data: {
            status:
              totalRefunded === originalAmount
                ? "REFUNDED"
                : "PAID",
          },
        });

        return {
          refund: updatedRefund,
          payment: updatedPayment,
          totalRefunded: toDecimal(totalRefunded),
          remainingAmount: toDecimal(
            originalAmount - totalRefunded
          ),
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  } catch (error) {
    handleTransactionError(error);
  }
};

// ======================================
// 3. FAIL REFUND
// ======================================

const failRefund = async (refundId, processedById) => {
  if (!Number.isInteger(refundId) || refundId <= 0) {
    throw createError("Invalid refund ID", 400);
  }

  if (!Number.isInteger(processedById) || processedById <= 0) {
    throw createError("Invalid staff user ID", 400);
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const refund = await tx.refund.findUnique({
          where: { id: refundId },
        });

        if (!refund) {
          throw createError("Refund not found", 404);
        }

        if (refund.status !== "PENDING") {
          throw createError(
            "Only pending refunds can be marked as failed",
            409
          );
        }

        const staff = await tx.user.findUnique({
          where: { id: processedById },
          select: { id: true, isActive: true },
        });

        if (!staff || !staff.isActive) {
          throw createError("Active staff user not found", 403);
        }

        return await tx.refund.update({
          where: { id: refundId },
          data: {
            status: "FAILED",
            processedById,
            processedAt: new Date(),
          },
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
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  } catch (error) {
    handleTransactionError(error);
  }
};

module.exports = {
  createRefund,
  completeRefund,
  failRefund,
};
