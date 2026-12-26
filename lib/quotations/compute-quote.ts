import type { MaterialCode, PostProcessing, Quotation } from "@prisma/client";
import { z } from "zod";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { getFilamentProfile } from "@/lib/estimation/filament-profile";
import { estimatePrint } from "@/lib/estimation/print-estimator";
import { calculateCost, ratesFor, type PriceBasis } from "@/lib/pricing/cost-calculator";
import { withReserve } from "@/lib/pricing/price-reserve";
import { loadPricingSettings } from "@/lib/pricing/settings";
import { formatIdr } from "@/lib/utils/money";
import {
  parsePriceComponents,
  summarizePriceComponents,
} from "./price-components";

const volumeSchema = z.object({ volume_cm3: z.number().positive() });

export type QuoteSource = {
  material_code: MaterialCode;
  quantity: number;
  post_processing: PostProcessing;
  geometry_metadata: unknown;
};

/**
 * Satu-satunya sumber angka penawaran yang disimpan. Semua masukan berasal dari
 * database; agen hanya boleh memilih warna, infill, dan jumlah dinding.
 */
export async function computeQuote(
  source: QuoteSource,
  choice: { color_name: string; infill_percent: number; wall_loops: number }
) {
  const geometry = volumeSchema.safeParse(source.geometry_metadata);
  if (!geometry.success) {
    throw new Error(
      "Volume model belum terukur. Jalankan parse_3d_model_metadata terlebih dahulu."
    );
  }
  const [profile, settings] = await Promise.all([
    getFilamentProfile(source.material_code, choice.color_name),
    loadPricingSettings(),
  ]);
  if (!profile) {
    throw new Error(
      `Profil material ${source.material_code} tidak ditemukan di database.`
    );
  }

  const estimate = estimatePrint({
    volume_cm3: geometry.data.volume_cm3,
    material_code: source.material_code,
    infill_percent: choice.infill_percent,
    wall_loops: choice.wall_loops,
    quantity: source.quantity,
    profile,
  });
  const reserve = withReserve(estimate, settings.price_reserve_percent);
  const priceOf = (grams: number, minutes: number, basis: PriceBasis) =>
    calculateCost({
      filament_grams_total: grams,
      price_per_gram_idr: profile.price_per_gram_idr,
      print_minutes_total: minutes,
      post_processing: source.post_processing,
      margin_percent: settings.default_margin_percent,
      settings,
      basis,
    });
  const cost = priceOf(
    estimate.filament_grams_total,
    estimate.print_minutes_total,
    "normal"
  );
  const ceiling = priceOf(
    reserve.max_filament_grams,
    reserve.max_print_minutes,
    "ceiling"
  ).rounded_price_idr;

  return {
    filament_grams_total: estimate.filament_grams_total,
    print_minutes_total: estimate.print_minutes_total,
    hpp_idr: cost.hpp_idr,
    rounded_price_idr: cost.rounded_price_idr,
    margin_percent: cost.margin_percent,
    ...reserve,
    price_ceiling_idr: ceiling,
    max_price_idr: ceiling,
  };
}

/**
 * Harga akhir dari pemakaian sebenarnya dan harga normal, tidak pernah di atas
 * harga maksimal.
 */
export async function computeFinalPrice(
  quotation: Pick<
    Quotation,
    "material_code" | "color_name" | "max_price_idr" | "margin_percent"
  >,
  postProcessing: PostProcessing,
  actual: {
    filament_grams: number;
    print_minutes: number;
    setup_fee_idr?: number;
  }
): Promise<number> {
  const [profile, settings] = await Promise.all([
    getFilamentProfile(quotation.material_code, quotation.color_name),
    loadPricingSettings(),
  ]);
  if (!profile) {
    throw new Error(
      `Profil material ${quotation.material_code} tidak ditemukan di database.`
    );
  }
  const setupCeiling = ratesFor(settings, "ceiling").setup_fee;
  if (actual.setup_fee_idr !== undefined && actual.setup_fee_idr > setupCeiling) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `Biaya persiapan paling tinggi ${formatIdr(setupCeiling)}.`,
      400
    );
  }
  const cost = calculateCost({
    filament_grams_total: actual.filament_grams,
    price_per_gram_idr: profile.price_per_gram_idr,
    print_minutes_total: actual.print_minutes,
    post_processing: postProcessing,
    margin_percent: Number(quotation.margin_percent),
    settings,
    setup_fee_idr: actual.setup_fee_idr,
  });
  return Math.min(cost.rounded_price_idr, quotation.max_price_idr);
}

/**
 * Rincian harga untuk layar persetujuan. Null bila harga filamen atau tarif
 * sudah berubah sejak penawaran dibuat, supaya tabelnya tidak menyesatkan.
 */
export async function explainQuote(
  quotation: Pick<
    Quotation,
    | "material_code"
    | "color_name"
    | "margin_percent"
    | "filament_grams_total"
    | "print_minutes_total"
    | "max_filament_grams"
    | "max_print_minutes"
    | "rounded_price_idr"
    | "price_ceiling_idr"
    | "max_price_idr"
  > & { price_components?: unknown },
  postProcessing: PostProcessing
) {
  const customComponents = parsePriceComponents(quotation.price_components);
  const [profile, settings] = await Promise.all([
    getFilamentProfile(quotation.material_code, quotation.color_name),
    loadPricingSettings(),
  ]);
  const breakdown = profile
    ? (grams: number, minutes: number, basis: PriceBasis) => {
        const cost = calculateCost({
          filament_grams_total: grams,
          price_per_gram_idr: profile.price_per_gram_idr,
          print_minutes_total: minutes,
          post_processing: postProcessing,
          margin_percent: Number(quotation.margin_percent),
          settings,
          basis,
        });
        return {
          ...cost.cost_breakdown_idr,
          margin: cost.suggested_price_idr - cost.hpp_idr,
          rounding: cost.rounded_price_idr - cost.suggested_price_idr,
          total: cost.rounded_price_idr,
        };
      }
    : null;

  if (customComponents) {
    const custom = summarizePriceComponents(customComponents);
    if (custom.total < quotation.max_price_idr) {
      return null;
    }
    const maybeEstimate = breakdown
      ? breakdown(
          Number(quotation.filament_grams_total),
          quotation.print_minutes_total,
          "normal"
        )
      : null;
    const estimate =
      maybeEstimate && maybeEstimate.total === quotation.rounded_price_idr
        ? maybeEstimate
        : custom.ceiling;
    return { estimate, ceiling: custom.ceiling };
  }

  if (!breakdown) {
    return null;
  }
  const estimate = breakdown(
    Number(quotation.filament_grams_total),
    quotation.print_minutes_total,
    "normal"
  );
  const ceiling = breakdown(
    Number(quotation.max_filament_grams),
    quotation.max_print_minutes,
    "ceiling"
  );
  return estimate.total === quotation.rounded_price_idr &&
    ceiling.total === quotation.price_ceiling_idr
    ? { estimate, ceiling }
    : null;
}

export type QuoteExplanation = NonNullable<
  Awaited<ReturnType<typeof explainQuote>>
>;
