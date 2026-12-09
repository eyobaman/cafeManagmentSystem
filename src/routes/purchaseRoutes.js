
const express = require("express");
const router = express.Router();

const {
  createPurchase,
  getAllPurchases,
  getPurchaseById,
  updatePurchase,
} = require("../controllers/purchaseController");

router.post("/", createPurchase);
router.get("/", getAllPurchases);
router.get("/:id", getPurchaseById);
router.put("/:id", updatePurchase);

module.exports = router;
