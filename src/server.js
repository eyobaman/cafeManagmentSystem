const express = require("express");

const categoryRoutes = require("./routes/categoryRoutes");
const menuItemRoutes = require("./routes/menuItemRoutes");
const cafeTableRoutes = require("./routes/cafeTableRoutes");
const orderRoutes = require("./routes/orderRoutes");
const orderItemRoutes = require("./routes/orderItemRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const authRoutes = require("./routes/authRoutes");
const { requireAuth } = require("./middleware/authMiddleware");
const refundRoutes = require("./routes/refundRoutes");
const ingredientRoutes = require("./routes/ingredientRoutes");
const unitRoutes = require("./routes/unitRoutes");
const stockMovementRoutes = require("./routes/stockMovementRoutes");
const supplierRoutes = require("./routes/supplierRoutes");
const purchaseRoutes = require("./routes/purchaseRoutes");
const recipeRoutes = require("./routes/recipeRoutes");

const app = express();

const PORT = 5000;

// Middleware
app.use(express.json());

// Routes
app.get("/", (req, res) => {
  res.json({
    message: "Cafe Management System API is running!",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/categories", requireAuth, categoryRoutes);
app.use("/api/menu-items", requireAuth, menuItemRoutes);
app.use("/api/tables", requireAuth, cafeTableRoutes);
app.use("/api/orders", requireAuth, orderRoutes);
app.use("/api/order-items", requireAuth, orderItemRoutes);
app.use("/api/payments", requireAuth, paymentRoutes);
app.use("/api/refunds", requireAuth, refundRoutes);
app.use("/api/ingredients", requireAuth, ingredientRoutes);
app.use("/api/units", requireAuth, unitRoutes);
app.use("/api/stock-movements", requireAuth, stockMovementRoutes);
app.use("/api/suppliers", requireAuth, supplierRoutes);
app.use("/api/purchases", requireAuth, purchaseRoutes);
app.use("/api/recipes", requireAuth, recipeRoutes);
// Start server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});