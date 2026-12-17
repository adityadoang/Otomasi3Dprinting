import { PrismaClient } from "@prisma/client";
import { resetDemoData } from "../lib/demo/seed-data";

const prisma = new PrismaClient();

async function main() {
  await resetDemoData(prisma);
  process.stdout.write("Seed selesai.\n");
}

main()
  .catch((err: unknown) => {
    process.stderr.write(`${String(err)}\n`);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
