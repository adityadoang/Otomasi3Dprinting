import { roundUpToMultiple } from "@/lib/utils/money";
import {
  DEFAULT_PRINTER_KW,
  POST_PROCESSING_LABOR_IDR,
  type PostProcessingType,
  type PricingSettings,
} from "./constants";

/**
 * `normal` untuk perkiraan dan harga akhir, `ceiling` untuk harga maksimal
 * yang dikunci saat penawaran dibuat.
 */
export type PriceBasis = "normal" | "ceiling";

export type CalculateCostInput = {
  filament_grams_total: number;
  price_per_gram_idr: number;
  print_minutes_total: number;
  post_processing: PostProcessingType;
  margin_percent: number;
  settings: PricingSettings;
  printer_kw?: number;
  basis?: PriceBasis;
  /** Biaya persiapan yang sebenarnya, bila berbeda dari pengaturan. */
  setup_fee_idr?: number;
};

export type CalculateCostOutput = {
  cost_breakdown_idr: {
    filament: number;
    electricity: number;
    machine_depreciation: number;
    setup: number;
    labor_post_processing: number;
    failure_buffer: number;
  };
  hpp_idr: number;
  margin_percent: number;
  suggested_price_idr: number;
  rounded_price_idr: number;
};

function finishingLaborIdr(
  postProcessing: PostProcessingType,
  settings: PricingSettings
): number {
  switch (postProcessing) {
    case "BASIC_SANDING":
      return (
        settings.post_processing_basic_sanding_idr ??
        POST_PROCESSING_LABOR_IDR.BASIC_SANDING
      );
    case "PAINTING":
      return (
        settings.post_processing_painting_idr ??
        POST_PROCESSING_LABOR_IDR.PAINTING
      );
    case "ASSEMBLY":
      return (
        settings.post_processing_assembly_idr ??
        POST_PROCESSING_LABOR_IDR.ASSEMBLY
      );
    case "NONE":
    default:
      return 0;
  }
}

/** Harga satuan untuk tiap basis. Batas tertinggi tidak pernah di bawah normal. */
export function ratesFor(
  settings: PricingSettings,
  basis: PriceBasis,
  printerKw = DEFAULT_PRINTER_KW
) {
  const normal = {
    electricity_per_hour: printerKw * settings.electricity_tariff_idr_per_kwh,
    machine_per_hour: settings.machine_depreciation_idr_per_hour,
    setup_fee: settings.setup_fee_idr,
    failure_percent: settings.failure_buffer_percent,
  };
  if (basis === "normal") {
    return normal;
  }
  return {
    electricity_per_hour: Math.max(
      normal.electricity_per_hour,
      settings.electricity_ceiling_idr_per_hour
    ),
    machine_per_hour: Math.max(
      normal.machine_per_hour,
      settings.machine_ceiling_idr_per_hour
    ),
    setup_fee: Math.max(normal.setup_fee, settings.setup_fee_ceiling_idr),
    failure_percent: Math.max(
      normal.failure_percent,
      settings.failure_buffer_ceiling_percent
    ),
  };
}

export function calculateCost(input: CalculateCostInput): CalculateCostOutput {
  const hours = input.print_minutes_total / 60;
  const rates = ratesFor(
    input.settings,
    input.basis ?? "normal",
    input.printer_kw
  );

  const filament = Math.round(
    input.filament_grams_total * input.price_per_gram_idr
  );
  const electricity = Math.round(hours * rates.electricity_per_hour);
  const machineDepreciation = Math.round(hours * rates.machine_per_hour);
  const setup = Math.round(input.setup_fee_idr ?? rates.setup_fee);
  const laborPostProcessing = finishingLaborIdr(
    input.post_processing,
    input.settings
  );

  const subtotal =
    filament + electricity + machineDepreciation + setup + laborPostProcessing;
  const failureBuffer = Math.round(subtotal * (rates.failure_percent / 100));
  const hppIdr = subtotal + failureBuffer;
  const suggestedPriceIdr = Math.round(
    hppIdr * (1 + input.margin_percent / 100)
  );
  const roundedPriceIdr = roundUpToMultiple(
    Math.max(suggestedPriceIdr, input.settings.minimum_order_idr),
    input.settings.price_rounding_idr
  );

  return {
    cost_breakdown_idr: {
      filament,
      electricity,
      machine_depreciation: machineDepreciation,
      setup,
      labor_post_processing: laborPostProcessing,
      failure_buffer: failureBuffer,
    },
    hpp_idr: hppIdr,
    margin_percent: input.margin_percent,
    suggested_price_idr: suggestedPriceIdr,
    rounded_price_idr: roundedPriceIdr,
  };
}
