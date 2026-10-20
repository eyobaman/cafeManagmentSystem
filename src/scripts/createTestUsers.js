
require("dotenv").config();

const bcrypt = require("bcryptjs");
const prisma = require("../lib/prisma");
const readline = require("node:readline");

function askHidden(question) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;

    if (!input.isTTY || typeof input.setRawMode !== "function") {
      reject(new Error("Run this script in an interactive terminal."));
      return;
    }

    let value = "";
    process.stdout.write(question);
    input.setRawMode(true);
    input.resume();
    input.setEncoding("utf8");

    const onData = (char) => {
      if (char === "\u0003") {
        input.setRawMode(false);
        input.pause();
        input.removeListener("data", onData);
        reject(new Error("Cancelled."));
        return;
      }

      if (char === "\r" || char === "\n") {
        input.setRawMode(false);
        input.pause();
        input.removeListener("data", onData);
        process.stdout.write("\n");
        resolve(value);
        return;
      }

      if (char === "\u007f" || char === "\b") {
        value = value.slice(0, -1);
      } else if (char >= " ") {
        value += char;
      }
    };

    input.on("data", onData);
  });
}

const testUsers = [
  {
    name: "Test Cashier",
    email: "cashier@cafe.com",
    role: "CASHIER",
  },
  {
    name: "Test Manager",
    email: "manager@cafe.com",
    role: "MANAGER",
  },
  {
    name: "Test Waiter",
    email: "waiter@cafe.com",
    role: "WAITER",
  },
  {
    name: "Test Kitchen",
    email: "kitchen@cafe.com",
    role: "KITCHEN",
  }
];

async function main() {
  for (const staff of testUsers) {
    const existing = await prisma.user.findUnique({
      where: { email: staff.email },
      select: { id: true },
    });

    if (existing) {
      console.log(
        `${staff.email} already exists. Skipping without changes.`
      );
      continue;
    }

    const password = await askHidden(
      `Choose a password for ${staff.email}: `
    );

    if (
      password.length < 4 ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      throw new Error(
        "Use at least 4 characters and no more than 72 UTF-8 bytes."
      );
    }

    const confirmation = await askHidden("Confirm password: ");

    if (password !== confirmation) {
      throw new Error(
        `Passwords did not match for ${staff.email}. No account created for this user.`
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await prisma.user.create({
      data: {
        name: staff.name,
        email: staff.email,
        password: passwordHash,
        role: staff.role,
        isActive: true,
      },
    });

    console.log(`Created ${staff.role} account: ${staff.email}`);
  }

  console.log("Staff account setup finished.");
}

main()
  .catch((error) => {
    console.error("Setup failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
