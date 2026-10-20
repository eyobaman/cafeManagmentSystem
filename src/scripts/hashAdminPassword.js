
require("dotenv").config();

const bcrypt = require("bcryptjs");
const prisma = require("../lib/prisma");

async function main() {
  const email = "admin@cafe.com";

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      password: true,
    },
  });

  if (!user) {
    throw new Error(`Admin account not found: ${email}`);
  }

  // Avoid accidentally hashing an existing bcrypt hash again.
  if (/^\$2[aby]\$\d{2}\$/.test(user.password)) {
    console.log("Password already appears to be a bcrypt hash.");
    return;
  }

  // Hash the current stored password without printing it.
  const hashedPassword = await bcrypt.hash(user.password, 12);

  await prisma.user.update({
    where: { id: user.id },
    data: { password: hashedPassword },
  });

  console.log(`Password securely hashed for ${user.email}.`);
}

main()
  .catch((error) => {
    console.error("Password conversion failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
