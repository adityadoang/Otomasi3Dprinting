import type { MachineSchedule, Prisma } from "@prisma/client";
import { z } from "zod";
import { AppError, ERROR_CODES } from "@/lib/errors";

export const wastedGramsSchema = z
  .number({ message: "Isi filamen yang terbuang dalam gram." })
  .min(0, "Filamen terbuang tidak boleh minus.")
  .max(100_000, "Filamen terbuang paling banyak 100.000 gram.");

/** Mengurangi stok sebanyak filamen yang terbuang oleh cetakan yang dihentikan. */
export async function recordWaste(
  tx: Prisma.TransactionClient,
  schedule: Pick<MachineSchedule, "status" | "filament_id">,
  grams: number | undefined,
  next: "ulang" | "batal"
) {
  if (schedule.status !== "PRINTING") {
    return;
  }
  if (grams === undefined) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Cetakannya sudah berjalan. Isi filamen yang terbuang dalam gram, atau 0 bila belum ada.",
      400
    );
  }
  if (!schedule.filament_id || grams === 0) {
    return;
  }
  const filament = await tx.filament.findUniqueOrThrow({
    where: { id: schedule.filament_id },
  });
  const reserved = Number(filament.reserved_grams);
  const left = Number(filament.stock_grams) - grams;
  if (next === "ulang" && left < reserved) {
    throw new AppError(
      ERROR_CODES.INSUFFICIENT_STOCK,
      "Sisa filamennya tidak cukup untuk mengulang cetakan ini. Isi stok dulu, atau batalkan pesanannya.",
      409
    );
  }
  await tx.filament.update({
    where: { id: filament.id },
    // Catatan stok bisa meleset dari gulungan asli, tetapi tidak boleh minus.
    data: { stock_grams: Math.max(reserved, left) },
  });
}
