import { z } from "zod";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";

/** Di bawah angka ini penjual diingatkan untuk membeli filamen lagi. */
export const REFILL_LIMIT_GRAMS = 500;

const grams = z
  .number({ message: "Isi berat dalam gram." })
  .positive("Berat harus lebih dari 0 gram.")
  .max(100_000, "Berat paling banyak 100.000 gram.");
const spoolPrice = z
  .number({ message: "Isi harga per gulungan." })
  .int("Harga harus bilangan bulat.")
  .min(1_000, "Harga per gulungan paling sedikit Rp1.000.")
  .max(10_000_000, "Harga per gulungan paling banyak Rp10.000.000.");

export const newFilamentSchema = z.object({
  material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]),
  brand: z.string().trim().min(1, "Isi mereknya.").max(50),
  color_name: z.string().trim().min(1, "Isi nama warnanya.").max(50),
  color_hex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Pilih warna filamennya."),
  stock_grams: grams,
  price_per_spool_idr: spoolPrice,
});

export const restockSchema = z.object({
  grams,
  price_per_spool_idr: spoolPrice.optional(),
});

// Dipakai bila belum ada filamen sejenis yang bisa dicontoh.
const DENSITY = { PLA: 1.24, PETG: 1.27, ABS: 1.04, RESIN_STD: 1.1 };

export async function addFilament(input: z.infer<typeof newFilamentSchema>) {
  const sameMaterial = await db.filament.findMany({
    where: { material_code: input.material_code },
  });
  // Agen memilih filamen dari bahan dan warna, jadi pasangan itu harus tunggal.
  const taken = sameMaterial.some(
    (f) => f.color_name.toLowerCase() === input.color_name.toLowerCase()
  );
  if (taken) {
    throw new AppError(
      ERROR_CODES.INVALID_STATE,
      "Filamen dengan bahan dan warna ini sudah ada. Pakai Catat pembelian untuk menambah stoknya.",
      409
    );
  }
  const twin = sameMaterial[0];
  return db.filament.create({
    data: {
      ...input,
      density_g_cm3: twin?.density_g_cm3 ?? DENSITY[input.material_code],
      time_factor_min_per_gram: twin?.time_factor_min_per_gram ?? 3,
    },
    select: { id: true },
  });
}

export async function restockFilament(
  id: string,
  input: z.infer<typeof restockSchema>
) {
  const updated = await db.filament.updateMany({
    where: { id },
    data: {
      stock_grams: { increment: input.grams },
      price_per_spool_idr: input.price_per_spool_idr,
    },
  });
  if (updated.count === 0) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Filamen tidak ditemukan.", 404);
  }
}
