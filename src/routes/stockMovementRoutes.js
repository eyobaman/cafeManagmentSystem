
const express = require("express");
const router = express.Router();

const {
  createStockMovement,
  getAllStockMovements,
  getStockMovementById,
} = require("../controllers/stockMovementController");

router.post("/", createStockMovement);
router.get("/", getAllStockMovements);
router.get("/:id", getStockMovementById);

module.exports = router;
