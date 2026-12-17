import type { MaterialCode, Prisma } from "@prisma/client";
import { AppError, ERROR_CODES } from "@/lib/errors";

type StockNeed = {
  material_code: MaterialCode;
  color_name: string;
  grams: number;
};

/** Mengembalikan gulungan yang stok bebasnya cukup, atau melempar 409. */
export async function assertStockAvailable(
  tx: Prisma.TransactionClient,
  need: StockNeed
) {
  const filaments = await tx.filament.findMany({
    where: { material_code: need.material_code },
    orderBy: { stock_grams: "desc" },
  });

  const target = filaments.find(
    (f) => f.color_name.trim().toLowerCase() === need.color_name.trim().toLowerCase()
  );

  if (!target) {
    throw new AppError(
      ERROR_CODES.INSUFFICIENT_STOCK,
      `Stok filamen ${need.material_code} warna ${need.color_name} tidak ditemukan.`,
      409
    );
  }

  const available = Number(target.stock_grams) - Number(target.reserved_grams);
  if (available < need.grams) {
    throw new AppError(
      ERROR_CODES.INSUFFICIENT_STOCK,
      `Stok tersedia (${available.toFixed(2)} g) kurang dari kebutuhan (${need.grams.toFixed(2)} g).`,
      409,
      {
        available_grams: available,
        required_grams: need.grams,
      }
    );
  }

  return target;
}

export async function reserveFilamentStock(
  tx: Prisma.TransactionClient,
  need: StockNeed
): Promise<{ filamentId: string; reservedGrams: number }> {
  const target = await assertStockAvailable(tx, need);
  await tx.filament.update({
    where: { id: target.id },
    data: { reserved_grams: { increment: need.grams } },
  });
  return { filamentId: target.id, reservedGrams: need.grams };
}
