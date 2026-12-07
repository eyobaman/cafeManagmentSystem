
const express = require("express");
const router = express.Router();

const {
  createIngredient,
  getAllIngredients,
  getIngredientById,
  updateIngredient,
  deleteIngredient,
} = require("../controllers/ingredientController");

// GET all ingredients
router.get("/", getAllIngredients);

// GET ingredient by ID
router.get("/:id", getIngredientById);

// CREATE ingredient
router.post("/", createIngredient);

// UPDATE ingredient
router.put("/:id", updateIngredient);

// DELETE (deactivate) ingredient
router.delete("/:id", deleteIngredient);

module.exports = router;
