import type { MaterialCode } from "@prisma/client";
import { db } from "@/lib/db";
import type { BoundingBoxMm } from "@/lib/geometry/types";
import { findFreeSlots } from "@/lib/scheduling/find-slots";

/** Perkiraan selesai bila dibayar sekarang, atau alasan belum bisa dibayar. */
export async function checkFulfillable(input: {
  material_code: MaterialCode;
  color_name: string;
  max_filament_grams: number;
  max_print_minutes: number;
  deadline: Date;
  box: BoundingBoxMm | null;
}): Promise<{ finish: Date | null; problem: string | null }> {
  const filaments = await db.filament.findMany({
    where: {
      material_code: input.material_code,
      color_name: { equals: input.color_name, mode: "insensitive" },
    },
  });
  const hasStock = filaments.some(
    (f) =>
      Number(f.stock_grams) - Number(f.reserved_grams) >=
      input.max_filament_grams
  );
  if (!hasStock) {
    return {
      finish: null,
      problem:
        "Bahan untuk pesanan ini baru saja habis. Penjual perlu mengisi stok dulu.",
    };
  }
  const { slots } = await findFreeSlots(db, {
    material_code: input.material_code,
    duration_minutes: input.max_print_minutes,
    earliest_start: new Date(),
    deadline: input.deadline,
    box: input.box,
  });
  if (!slots[0]) {
    return {
      finish: null,
      problem:
        "Mesin sudah penuh sampai tanggal yang kamu minta. Hubungi penjual untuk mengatur ulang.",
    };
  }
  return { finish: slots[0].end, problem: null };
}
