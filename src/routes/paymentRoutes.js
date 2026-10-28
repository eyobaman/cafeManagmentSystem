
const express = require("express");

const {
  getPayments,
  getPaymentById,
  createPayment,
  updatePayment,
  deletePayment,
  confirmPaymentController,
  failPaymentController,
} = require("../controllers/paymentController");

const { requireRole } = require("../middleware/authMiddleware");

const router = express.Router();

// All authenticated staff may view payments.
// requireAuth is already applied in server.js.

router.get("/", getPayments);
router.get("/:id", getPaymentById);

// Only authorized financial staff can create payments.
router.post(
  "/",
  requireRole("ADMIN", "MANAGER", "CASHIER"),
  createPayment
);

// Restrict editing and deletion to managers and admins.
router.put(
  "/:id",
  requireRole("ADMIN", "MANAGER"),
  updatePayment
);

router.delete(
  "/:id",
  requireRole("ADMIN", "MANAGER"),
  deletePayment
);
  
router.patch(
  "/:id/confirm",
  requireRole("ADMIN", "MANAGER", "CASHIER"),
  confirmPaymentController
);

router.patch(
  "/:id/fail",
  requireRole("ADMIN", "MANAGER", "CASHIER"),
  failPaymentController
);

module.exports = router;
