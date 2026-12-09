
const prisma = require("../lib/prisma");

// POST /api/purchases
const createPurchase = async (req, res) => {
  try {
    const {
      supplierId,
      invoiceNumber,
      purchaseDate,
      discount = 0,
      notes,
      items,
    } = req.body;

    const parsedSupplierId = Number(supplierId);
    const parsedDiscount = Number(discount);

    if (!Number.isInteger(parsedSupplierId) || parsedSupplierId <= 0) {
      return res.status(400).json({
        message: "A valid supplier ID is required",
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: "At least one purchase item is required",
      });
    }

    if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
      return res.status(400).json({
        message: "Discount must be a non-negative number",
      });
    }

    let parsedDate;

    if (purchaseDate !== undefined) {
      parsedDate = new Date(purchaseDate);

      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          message: "Invalid purchase date",
        });
      }
    }

    const userId = req.user.id;

    const result = await prisma.$transaction(
      async (tx) => {
        const supplier = await tx.supplier.findUnique({
          where: { id: parsedSupplierId },
        });

        if (!supplier) {
          throw new Error("Supplier not found");
        }

        if (!supplier.isActive) {
          throw new Error("Supplier is inactive");
        }

        const preparedItems = [];
        let subtotalCents = 0;

        // Validate and prepare purchase items
        for (const item of items) {
          const ingredientId = Number(item.ingredientId);
          const unitId = Number(item.unitId);
          const quantity = Number(item.quantity);
          const unitCost = Number(item.unitCost);

          if (
            !Number.isInteger(ingredientId) ||
            ingredientId <= 0 ||
            !Number.isInteger(unitId) ||
            unitId <= 0
          ) {
            throw new Error("Invalid ingredient ID or unit ID");
          }

          if (!Number.isFinite(quantity) || quantity <= 0) {
            throw new Error("Purchase quantity must be positive");
          }

          if (!Number.isFinite(unitCost) || unitCost < 0) {
            throw new Error("Unit cost must be non-negative");
          }

          const ingredient = await tx.ingredient.findUnique({
            where: { id: ingredientId },
            include: { stockUnit: true },
          });

          if (!ingredient) {
            throw new Error(`Ingredient ${ingredientId} not found`);
          }

          if (!ingredient.isActive) {
            throw new Error(`Ingredient ${ingredient.name} is inactive`);
          }

          const unit = await tx.unit.findUnique({
            where: { id: unitId },
          });

          if (!unit) {
            throw new Error(`Unit ${unitId} not found`);
          }

          if (unit.type !== ingredient.stockUnit.type) {
            throw new Error(
              `Unit type does not match the stock unit for ${ingredient.name}`
            );
          }

          const conversionFactor =
            Number(unit.conversionFactor) /
            Number(ingredient.stockUnit.conversionFactor);

          const stockQuantity = Number(
            (quantity * conversionFactor).toFixed(3)
          );

          const stockUnitCost = Number(
            (unitCost / conversionFactor).toFixed(2)
          );

          const lineSubtotalCents = Math.round(
            quantity * unitCost * 100
          );

          subtotalCents += lineSubtotalCents;

          preparedItems.push({
            ingredient,
            unit,
            quantity,
            unitCost,
            conversionFactor,
            stockQuantity,
            stockUnitCost,
            subtotal: lineSubtotalCents / 100,
          });
        }

        const discountCents = Math.round(parsedDiscount * 100);
        const totalCents = subtotalCents - discountCents;

        if (totalCents < 0) {
          throw new Error("Discount cannot exceed purchase subtotal");
        }

        // Create purchase
        const purchase = await tx.purchase.create({
          data: {
            supplierId: parsedSupplierId,
            invoiceNumber: invoiceNumber || null,
            purchaseDate: parsedDate || new Date(),
            subtotal: subtotalCents / 100,
            discount: discountCents / 100,
            total: totalCents / 100,
            notes: notes || null,
          },
        });

        // Create purchase items, update stock and record movements
        for (const item of preparedItems) {
          await tx.purchaseItem.create({
            data: {
              quantity: item.quantity,
              unitCost: item.unitCost,
              subtotal: item.subtotal,
              unitId: item.unit.id,
              conversionFactor: item.conversionFactor,
              purchaseId: purchase.id,
              ingredientId: item.ingredient.id,
            },
          });

          const oldQuantity = Number(item.ingredient.quantity);
          const oldCost = Number(item.ingredient.costPerUnit);

          const newQuantity = Number(
            (oldQuantity + item.stockQuantity).toFixed(3)
          );

          // Calculate weighted average cost per stock unit
          const newCost =
            newQuantity > 0
              ? Number(
                  (
                    (oldQuantity * oldCost +
                      item.stockQuantity * item.stockUnitCost) /
                    newQuantity
                  ).toFixed(2)
                )
              : 0;

          await tx.ingredient.update({
            where: { id: item.ingredient.id },
            data: {
              quantity: newQuantity,
              costPerUnit: newCost,
            },
          });

          await tx.stockMovement.create({
            data: {
              type: "PURCHASE",
              quantity: item.stockQuantity,
              unitCost: item.stockUnitCost,
              reference: invoiceNumber || `PURCHASE-${purchase.id}`,
              notes: `Stock received from ${supplier.name}`,
              ingredientId: item.ingredient.id,
              userId,
            },
          });
        }

        // Return complete purchase details
        return tx.purchase.findUnique({
          where: { id: purchase.id },
          include: {
            supplier: true,
            purchaseItems: {
              include: {
                ingredient: { include: { stockUnit: true } },
                unit: true,
              },
            },
          },
        });
      },
      {
        isolationLevel: "Serializable",
      }
    );

    return res.status(201).json({
      message: "Purchase created successfully",
      purchase: result,
    });
  } catch (error) {
    console.error("Create purchase error:", error);

    if (error.code === "P2034") {
      return res.status(409).json({
        message: "Concurrent stock update detected. Please try again.",
      });
    }

    const knownErrors = [
      "Supplier not found",
      "Supplier is inactive",
      "Invalid ingredient ID or unit ID",
      "Purchase quantity must be positive",
      "Unit cost must be non-negative",
      "Discount cannot exceed purchase subtotal",
    ];

    const statusCode =
      knownErrors.includes(error.message) ||
      error.message.startsWith("Ingredient") ||
      error.message.startsWith("Unit")
        ? 400
        : 500;

    return res.status(statusCode).json({
      message: error.message || "Failed to create purchase",
    });
  }
};

// GET /api/purchases
const getAllPurchases = async (req, res) => {
  try {
    const purchases = await prisma.purchase.findMany({
      include: {
        supplier: true,
        purchaseItems: {
          include: {
            ingredient: true,
            unit: true,
          },
        },
      },
      orderBy: {
        purchaseDate: "desc",
      },
    });

    return res.status(200).json({
      count: purchases.length,
      purchases,
    });
  } catch (error) {
    console.error("Get purchases error:", error);

    return res.status(500).json({
      message: "Failed to retrieve purchases",
    });
  }
};

// GET /api/purchases/:id
const getPurchaseById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid purchase ID",
      });
    }

    const purchase = await prisma.purchase.findUnique({
      where: { id },
      include: {
        supplier: true,
        purchaseItems: {
          include: {
            ingredient: {
              include: { stockUnit: true },
            },
            unit: true,
          },
        },
      },
    });

    if (!purchase) {
      return res.status(404).json({
        message: "Purchase not found",
      });
    }

    return res.status(200).json({ purchase });
  } catch (error) {
    console.error("Get purchase error:", error);

    return res.status(500).json({
      message: "Failed to retrieve purchase",
    });
  }
};


// PUT /api/purchases/:id
const updatePurchase = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid purchase ID",
      });
    }

    const existingPurchase = await prisma.purchase.findUnique({
      where: { id },
    });

    if (!existingPurchase) {
      return res.status(404).json({
        message: "Purchase not found",
      });
    }

    const { invoiceNumber, purchaseDate, notes } = req.body;

    const data = {};

    if (invoiceNumber !== undefined) {
      if (
        invoiceNumber !== null &&
        typeof invoiceNumber !== "string"
      ) {
        return res.status(400).json({
          message: "Invoice number must be a string or null",
        });
      }

      data.invoiceNumber = invoiceNumber?.trim() || null;
    }

    if (purchaseDate !== undefined) {
      const parsedDate = new Date(purchaseDate);

      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          message: "Invalid purchase date",
        });
      }

      data.purchaseDate = parsedDate;
    }

    if (notes !== undefined) {
      if (notes !== null && typeof notes !== "string") {
        return res.status(400).json({
          message: "Notes must be a string or null",
        });
      }

      data.notes = notes?.trim() || null;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        message: "No valid fields provided for update",
      });
    }

    const purchase = await prisma.purchase.update({
      where: { id },
      data,
      include: {
        supplier: true,
        purchaseItems: {
          include: {
            ingredient: true,
            unit: true,
          },
        },
      },
    });

    return res.status(200).json({
      message: "Purchase information updated successfully",
      purchase,
    });
  } catch (error) {
    console.error("Update purchase error:", error);

    return res.status(500).json({
      message: "Failed to update purchase",
    });
  }
};


module.exports = {
  createPurchase,
  getAllPurchases,
  getPurchaseById,
  updatePurchase,

};
