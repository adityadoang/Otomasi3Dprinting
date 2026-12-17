import type { MaterialCode } from "@prisma/client";
import { db } from "@/lib/db";
import type { FilamentProfile, MaterialCodeType } from "./print-estimator";

/** Memakai data warna yang diminta; bila warnanya tidak ada, rata-rata material. */
export async function getFilamentProfile(
  materialCode: MaterialCodeType,
  colorName?: string
): Promise<FilamentProfile | null> {
  const all = await db.filament.findMany({
    where: { material_code: materialCode as MaterialCode },
  });

  const wanted = colorName?.trim().toLowerCase();
  const sameColor = all.filter(
    (r) => r.color_name.trim().toLowerCase() === wanted
  );
  const rows = sameColor.length > 0 ? sameColor : all;

  if (rows.length === 0) {
    return null;
  }

  const count = rows.length;
  const densitySum = rows.reduce((acc, r) => acc + Number(r.density_g_cm3), 0);
  const timeFactorSum = rows.reduce(
    (acc, r) => acc + Number(r.time_factor_min_per_gram),
    0
  );
  const overheadSum = rows.reduce((acc, r) => acc + r.setup_overhead_min, 0);
  const pricePerGramSum = rows.reduce(
    (acc, r) => acc + r.price_per_spool_idr / r.spool_weight_grams,
    0
  );

  return {
    material_code: materialCode,
    density_g_cm3: Math.round((densitySum / count) * 1000) / 1000,
    time_factor_min_per_gram: Math.round((timeFactorSum / count) * 1000) / 1000,
    setup_overhead_min: Math.round(overheadSum / count),
    price_per_gram_idr: pricePerGramSum / count,
  };
}
