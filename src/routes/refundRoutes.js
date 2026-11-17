const express = require("express");

const {
  getRefunds,
  getRefundById,
  createRefundController,
  completeRefundController,
  failRefundController,
} = require("../controllers/refundController");

const { requireRole } = require("../middleware/authMiddleware");

const router = express.Router();

// View refunds
router.get("/", getRefunds);
router.get("/:id", getRefundById);

// Request a refund
router.post(
  "/",
  requireRole("ADMIN", "MANAGER", "CASHIER"),
  createRefundController
);

// Only managers and admins can process refunds
router.patch(
  "/:id/complete",
  requireRole("ADMIN", "MANAGER"),
  completeRefundController
);

router.patch(
  "/:id/fail",
  requireRole("ADMIN", "MANAGER"),
  failRefundController
);

module.exports = router;