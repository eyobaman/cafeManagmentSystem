
const prisma = require("../lib/prisma");

// POST /api/suppliers
const createSupplier = async (req, res) => {
  try {
    const { name, phone, email, address } = req.body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({
        message: "Supplier name is required",
      });
    }

    const supplier = await prisma.supplier.create({
      data: {
        name: name.trim(),
        phone: phone?.trim() || null,
        email: email?.trim() || null,
        address: address?.trim() || null,
      },
    });

    return res.status(201).json({
      message: "Supplier created successfully",
      supplier,
    });
  } catch (error) {
    console.error("Create supplier error:", error);

    if (error.code === "P2002") {
      return res.status(409).json({
        message: "A supplier with this name already exists",
      });
    }

    return res.status(500).json({
      message: "Failed to create supplier",
    });
  }
};

// GET /api/suppliers
const getAllSuppliers = async (req, res) => {
  try {
    const suppliers = await prisma.supplier.findMany({
      include: {
        _count: {
          select: { purchases: true },
        },
      },
      orderBy: {
        name: "asc",
      },
    });

    return res.status(200).json({
      count: suppliers.length,
      suppliers,
    });
  } catch (error) {
    console.error("Get suppliers error:", error);

    return res.status(500).json({
      message: "Failed to retrieve suppliers",
    });
  }
};

// GET /api/suppliers/:id
const getSupplierById = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid supplier ID",
      });
    }

    const supplier = await prisma.supplier.findUnique({
      where: { id },
      include: {
        purchases: {
          orderBy: {
            purchaseDate: "desc",
          },
        },
        _count: {
          select: { purchases: true },
        },
      },
    });

    if (!supplier) {
      return res.status(404).json({
        message: "Supplier not found",
      });
    }

    return res.status(200).json({ supplier });
  } catch (error) {
    console.error("Get supplier error:", error);

    return res.status(500).json({
      message: "Failed to retrieve supplier",
    });
  }
};

// PUT /api/suppliers/:id
const updateSupplier = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid supplier ID",
      });
    }

    const existingSupplier = await prisma.supplier.findUnique({
      where: { id },
    });

    if (!existingSupplier) {
      return res.status(404).json({
        message: "Supplier not found",
      });
    }

    const { name, phone, email, address, isActive } = req.body;

    const data = {};

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          message: "Supplier name cannot be empty",
        });
      }

      data.name = name.trim();
    }

    if (phone !== undefined) {
      data.phone = typeof phone === "string" ? phone.trim() || null : phone;
    }

    if (email !== undefined) {
      data.email = typeof email === "string" ? email.trim() || null : email;
    }

    if (address !== undefined) {
      data.address =
        typeof address === "string" ? address.trim() || null : address;
    }

    if (isActive !== undefined) {
      if (typeof isActive !== "boolean") {
        return res.status(400).json({
          message: "isActive must be true or false",
        });
      }

      data.isActive = isActive;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        message: "No valid fields provided for update",
      });
    }

    const supplier = await prisma.supplier.update({
      where: { id },
      data,
    });

    return res.status(200).json({
      message: "Supplier updated successfully",
      supplier,
    });
  } catch (error) {
    console.error("Update supplier error:", error);

    if (error.code === "P2002") {
      return res.status(409).json({
        message: "A supplier with this name already exists",
      });
    }

    return res.status(500).json({
      message: "Failed to update supplier",
    });
  }
};

// DELETE /api/suppliers/:id
const deleteSupplier = async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: "Invalid supplier ID",
      });
    }

    const existingSupplier = await prisma.supplier.findUnique({
      where: { id },
    });

    if (!existingSupplier) {
      return res.status(404).json({
        message: "Supplier not found",
      });
    }

    if (!existingSupplier.isActive) {
      return res.status(400).json({
        message: "Supplier is already inactive",
      });
    }

    const supplier = await prisma.supplier.update({
      where: { id },
      data: { isActive: false },
    });

    return res.status(200).json({
      message: "Supplier deactivated successfully",
      supplier,
    });
  } catch (error) {
    console.error("Delete supplier error:", error);

    return res.status(500).json({
      message: "Failed to deactivate supplier",
    });
  }
};

module.exports = {
  createSupplier,
  getAllSuppliers,
  getSupplierById,
  updateSupplier,
  deleteSupplier,
};
