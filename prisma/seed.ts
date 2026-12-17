import { PrismaClient } from "@prisma/client";
import { resetDemoData } from "../lib/demo/seed-data";

const prisma = new PrismaClient();

async function main() {
  const { demoAccountsReady } = await resetDemoData(prisma);
  process.stdout.write("Seed selesai.\n");
  if (!demoAccountsReady) {
    process.stderr.write(
      "Akun demo TIDAK dibuat: isi DEMO_ACCOUNT_PASSWORD di .env lalu jalankan seed lagi.\n"
    );
  }
}

main()
  .catch((err: unknown) => {
    process.stderr.write(`${String(err)}\n`);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
