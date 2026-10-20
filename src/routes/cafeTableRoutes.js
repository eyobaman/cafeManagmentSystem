const express = require("express");

const {
  getCafeTables,
  getCafeTableById,
  createCafeTable,
  updateCafeTable,
  deleteCafeTable,
} = require("../controllers/cafeTableController");

const router = express.Router();

router.get("/", getCafeTables);
router.get("/:id", getCafeTableById);
router.post("/", createCafeTable);
router.put("/:id", updateCafeTable);
router.delete("/:id", deleteCafeTable);

module.exports = router;