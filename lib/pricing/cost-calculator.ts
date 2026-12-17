import { roundUpToMultiple } from "@/lib/utils/money";
import {
  DEFAULT_PRINTER_KW,
  POST_PROCESSING_LABOR_IDR,
  type PostProcessingType,
  type PricingSettings,
} from "./constants";

export type CalculateCostInput = {
  filament_grams_total: number;
  price_per_gram_idr: number;
  print_minutes_total: number;
  post_processing: PostProcessingType;
  margin_percent: number;
  settings: PricingSettings;
  printer_kw?: number;
};

export type CalculateCostOutput = {
  cost_breakdown_idr: {
    filament: number;
    electricity: number;
    machine_depreciation: number;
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

export function calculateCost(input: CalculateCostInput): CalculateCostOutput {
  const hours = input.print_minutes_total / 60;
  const printerKw = input.printer_kw ?? DEFAULT_PRINTER_KW;

  const filament = Math.round(
    input.filament_grams_total * input.price_per_gram_idr
  );
  const electricity = Math.round(
    hours * printerKw * input.settings.electricity_tariff_idr_per_kwh
  );
  const machineDepreciation = Math.round(
    hours * input.settings.machine_depreciation_idr_per_hour
  );
  const laborPostProcessing = finishingLaborIdr(
    input.post_processing,
    input.settings
  );

  const subtotal =
    filament + electricity + machineDepreciation + laborPostProcessing;
  const failureBuffer = Math.round(
    subtotal * (input.settings.failure_buffer_percent / 100)
  );
  const hppIdr = subtotal + failureBuffer;
  const suggestedPriceIdr = Math.round(
    hppIdr * (1 + input.margin_percent / 100)
  );
  const roundedPriceIdr = roundUpToMultiple(
    suggestedPriceIdr,
    input.settings.price_rounding_idr
  );

  return {
    cost_breakdown_idr: {
      filament,
      electricity,
      machine_depreciation: machineDepreciation,
      labor_post_processing: laborPostProcessing,
      failure_buffer: failureBuffer,
    },
    hpp_idr: hppIdr,
    margin_percent: input.margin_percent,
    suggested_price_idr: suggestedPriceIdr,
    rounded_price_idr: roundedPriceIdr,
  };
}
