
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

      return tx.payment.update({
        where: { id: paymentId },
        data: {
          status: "PAID",
          paidAt: new Date(),
        },
      });
    },
    {
      isolationLevel: "Serializable",
    }
  );
};

module.exports = { confirmPayment };
