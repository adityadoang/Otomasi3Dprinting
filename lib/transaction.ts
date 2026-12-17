import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

const MAX_ATTEMPTS = 4;

/** Transaksi Serializable yang diulang bila kalah balapan (P2034). */
export async function serializable<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (err: unknown) {
      const lostRace = (err as { code?: unknown } | null)?.code === "P2034";
      if (!lostRace || attempt >= MAX_ATTEMPTS) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
    }
  }
}
