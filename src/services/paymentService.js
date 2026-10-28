
const prisma = require("../lib/prisma");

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

      const paidPayments = await tx.payment.aggregate({
        where: {
          orderId: payment.orderId,
          status: "PAID",
        },
        _sum: { amount: true },
      });

      const totalPaid = Number(paidPayments._sum.amount || 0);
      const remaining = Number(order.total) - totalPaid;

      if (Number(payment.amount) > remaining) {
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

// Recalculate the overall order payment summary.
const updatedPaidPayments = await tx.payment.aggregate({
  where: {
    orderId: payment.orderId,
    status: "PAID",
  },
  _sum: {
    amount: true,
  },
});

const orderTotalCents = Math.round(
  Number(order.total) * 100
);

const totalPaidCents = Math.round(
  Number(updatedPaidPayments._sum.amount || 0) * 100
);

const remainingCents = orderTotalCents - totalPaidCents;

let paymentStatus;

if (totalPaidCents === 0) {
  paymentStatus = "UNPAID";
} else if (totalPaidCents < orderTotalCents) {
  paymentStatus = "PARTIALLY_PAID";
} else if (totalPaidCents === orderTotalCents) {
  paymentStatus = "PAID";
} else {
  paymentStatus = "OVERPAID";
}

return {
  payment: confirmedPayment,
  paymentSummary: {
    orderTotal: orderTotalCents / 100,
    totalPaid: totalPaidCents / 100,
    remainingBalance: Math.max(0, remainingCents) / 100,
    paymentStatus,
    overpaidAmount: Math.max(0, -remainingCents) / 100,
  },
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

      // Calculate the overall status from confirmed payments only.
      const paidPayments = await tx.payment.aggregate({
        where: {
          orderId: payment.orderId,
          status: "PAID",
        },
        _sum: { amount: true },
      });

      const totalCents = Math.round(Number(order.total) * 100);
      const paidCents = Math.round(
        Number(paidPayments._sum.amount || 0) * 100
      );
      const remainingCents = totalCents - paidCents;

      let paymentStatus = "UNPAID";

      if (paidCents > totalCents) {
        paymentStatus = "OVERPAID";
      } else if (paidCents === totalCents) {
        paymentStatus = "PAID";
      } else if (paidCents > 0) {
        paymentStatus = "PARTIALLY_PAID";
      }

      return {
        payment: failedPayment,
        paymentSummary: {
          orderTotal: totalCents / 100,
          totalPaid: paidCents / 100,
          remainingBalance: Math.max(0, remainingCents) / 100,
          paymentStatus,
          overpaidAmount: Math.max(0, -remainingCents) / 100,
        },
      };
    },
    {
      isolationLevel: "Serializable",
    }
  );
};


module.exports = { confirmPayment, failPayment, };
