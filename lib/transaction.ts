import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

const MAX_ATTEMPTS = 4;

/** P2034 dari Prisma, atau deadlock PostgreSQL yang tidak diberi kode. */
function lostRace(err: unknown): boolean {
  const { code, message } = (err ?? {}) as { code?: unknown; message?: unknown };
  return code === "P2034" || /40P01|40001/.test(String(message));
}

/** Transaksi Serializable yang diulang bila kalah balapan. */
export async function serializable<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (err: unknown) {
      if (!lostRace(err) || attempt >= MAX_ATTEMPTS) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, (20 + Math.random() * 40) * attempt));
    }
  }
}
