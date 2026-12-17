import type { Prisma, Quotation } from "@prisma/client";
import { AppError, ERROR_CODES } from "@/lib/errors";

export async function reserveFilamentStock(
  tx: Prisma.TransactionClient,
  quotation: Quotation
): Promise<{ filamentId: string; reservedGrams: number }> {
  const requiredGrams = Number(quotation.filament_grams_total);

  const filaments = await tx.filament.findMany({
    where: { material_code: quotation.material_code },
    orderBy: { stock_grams: "desc" },
  });

  const target = filaments.find(
    (f) => f.color_name.trim().toLowerCase() === quotation.color_name.trim().toLowerCase()
  );

  if (!target) {
    throw new AppError(
      ERROR_CODES.INSUFFICIENT_STOCK,
      `Stok filamen ${quotation.material_code} warna ${quotation.color_name} tidak ditemukan.`,
      409
    );
  }

  const available = Number(target.stock_grams) - Number(target.reserved_grams);
  if (available < requiredGrams) {
    throw new AppError(
      ERROR_CODES.INSUFFICIENT_STOCK,
      `Stok tersedia (${available.toFixed(2)} g) kurang dari kebutuhan (${requiredGrams.toFixed(2)} g).`,
      409,
      {
        available_grams: available,
        required_grams: requiredGrams,
      }
    );
  }

  await tx.filament.update({
    where: { id: target.id },
    data: {
      reserved_grams: {
        increment: requiredGrams,
      },
    },
  });

  return {
    filamentId: target.id,
    reservedGrams: requiredGrams,
  };
}
