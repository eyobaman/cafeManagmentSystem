

const prisma = require("../lib/prisma");

// Calculate the net amount received for an order,
// after subtracting all completed refunds.
const getNetPaidCents = async (tx, orderId) => {
  const payments = await tx.payment.findMany({
    where: {
      orderId,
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

  return payments.reduce((total, payment) => {
    const paymentCents = Math.round(
      Number(payment.amount) * 100
    );

    const refundedCents = payment.refunds.reduce(
      (sum, refund) =>
        sum + Math.round(Number(refund.amount) * 100),
      0
    );

    return total + paymentCents - refundedCents;
  }, 0);
};

// Build a consistent payment summary.
const buildPaymentSummary = (order, totalPaidCents) => {
  const orderTotalCents = Math.round(
    Number(order.total) * 100
  );

  const remainingCents = orderTotalCents - totalPaidCents;

  let paymentStatus;

  if (totalPaidCents <= 0 || orderTotalCents <= 0) {
    paymentStatus = "UNPAID";
  } else if (totalPaidCents < orderTotalCents) {
    paymentStatus = "PARTIALLY_PAID";
  } else if (totalPaidCents === orderTotalCents) {
    paymentStatus = "PAID";
  } else {
    paymentStatus = "OVERPAID";
  }

  return {
    orderTotal: orderTotalCents / 100,
    totalPaid: totalPaidCents / 100,
    remainingBalance: Math.max(0, remainingCents) / 100,
    paymentStatus,
    overpaidAmount: Math.max(0, -remainingCents) / 100,
  };
};

const confirmPayment = async (paymentId, staffUserId) => {
  return prisma.$transaction(
    async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
      });

      if (!payment) {
        const error = new Error("Payment not found");
        error.statusCode = 404;
        throw error;
      }

      if (payment.status !== "PENDING") {
        const error = new Error(
          "Only pending payments can be confirmed"
        );
        error.statusCode = 409;
        throw error;
      }

      const staff = await tx.user.findUnique({
        where: { id: staffUserId },
        select: { id: true, isActive: true },
      });

      if (!staff || !staff.isActive) {
        const error = new Error("Active staff account required");
        error.statusCode = 403;
        throw error;
      }

      const order = await tx.order.findUnique({
        where: { id: payment.orderId },
      });

      if (!order) {
        const error = new Error("Order not found");
        error.statusCode = 404;
        throw error;
      }

      // Calculate actual money received after refunds.
      const netPaidCents = await getNetPaidCents(
        tx,
        payment.orderId
      );

      const orderTotalCents = Math.round(
        Number(order.total) * 100
      );

      const remainingCents = orderTotalCents - netPaidCents;

      const paymentCents = Math.round(
        Number(payment.amount) * 100
      );

      if (paymentCents > remainingCents) {
        const error = new Error(
          "Payment exceeds the remaining order balance"
        );
        error.statusCode = 409;
        throw error;
      }

      const confirmedPayment = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: "PAID",
          paidAt: new Date(),
        },
      });

      // Recalculate after confirming the payment.
      const updatedNetPaidCents = await getNetPaidCents(
        tx,
        payment.orderId
      );

      return {
        payment: confirmedPayment,
        paymentSummary: buildPaymentSummary(
          order,
          updatedNetPaidCents
        ),
      };
    },
    {
      isolationLevel: "Serializable",
    }
  );
};

const failPayment = async (paymentId, staffUserId) => {
  return prisma.$transaction(
    async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
      });

      if (!payment) {
        const error = new Error("Payment not found");
        error.statusCode = 404;
        throw error;
      }

      if (payment.status !== "PENDING") {
        const error = new Error(
          "Only pending payments can be marked as failed"
        );
        error.statusCode = 409;
        throw error;
      }

      const staff = await tx.user.findUnique({
        where: { id: staffUserId },
        select: { id: true, isActive: true },
      });

      if (!staff || !staff.isActive) {
        const error = new Error("Active staff account required");
        error.statusCode = 403;
        throw error;
      }

      const order = await tx.order.findUnique({
        where: { id: payment.orderId },
      });

      if (!order) {
        const error = new Error("Order not found");
        error.statusCode = 404;
        throw error;
      }

      // A failed payment no longer reserves the order balance.
      const failedPayment = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: "FAILED",
          paidAt: null,
        },
      });

      const netPaidCents = await getNetPaidCents(
        tx,
        payment.orderId
      );

      return {
        payment: failedPayment,
        paymentSummary: buildPaymentSummary(
          order,
          netPaidCents
        ),
      };
    },
    {
      isolationLevel: "Serializable",
    }
  );
};

module.exports = {
  confirmPayment,
  failPayment,
};
