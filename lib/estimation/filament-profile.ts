import type { MaterialCode } from "@prisma/client";
import { db } from "@/lib/db";
import type { FilamentProfile, MaterialCodeType } from "./print-estimator";

export async function getFilamentProfile(
  materialCode: MaterialCodeType
): Promise<FilamentProfile | null> {
  const rows = await db.filament.findMany({
    where: { material_code: materialCode as MaterialCode },
  });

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
