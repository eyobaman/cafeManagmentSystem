require("dotenv").config();

const bcrypt = require("bcryptjs");
const prisma = require("../lib/prisma");

async function main() {
  const user = await prisma.user.findUnique({
    where: { email: "admin@cafe.com" },
  });

  if (!user) {
    console.log("Admin account not found.");
    return;
  }

  console.log("Email found:", user.email);
  console.log("Account active:", user.isActive);

  const isBcryptHash = /^\$2[aby]\$\d{2}\$/.test(user.password);
  console.log("Password looks like bcrypt:", isBcryptHash);

  if (isBcryptHash) {
    const password = require("node:readline/promises");
    const { stdin: input, stdout: output } = require("node:process");

    const rl = password.createInterface({ input, output });

    try {
      const enteredPassword = await rl.question(
        "Enter the password you are testing: "
      );

      const matches = await bcrypt.compare(
        enteredPassword,
        user.password
      );

      console.log("Password matches stored hash:", matches);
    } finally {
      rl.close();
    }
  }
}

main()
  .catch((error) => {
    console.error("Check failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });