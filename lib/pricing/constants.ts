export type PostProcessingType =
  | "NONE"
  | "BASIC_SANDING"
  | "PAINTING"
  | "ASSEMBLY";

export type PricingSettings = {
  electricity_tariff_idr_per_kwh: number;
  machine_depreciation_idr_per_hour: number;
  failure_buffer_percent: number;
  price_rounding_idr: number;
  default_margin_percent: number;
  /** Cadangan berat dan waktu untuk harga maksimal. */
  price_reserve_percent: number;
};

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  electricity_tariff_idr_per_kwh: 1444.7,
  machine_depreciation_idr_per_hour: 3000,
  failure_buffer_percent: 5,
  price_rounding_idr: 500,
  default_margin_percent: 40,
  price_reserve_percent: 15,
};

export const POST_PROCESSING_LABOR_IDR: Record<PostProcessingType, number> = {
  NONE: 0,
  BASIC_SANDING: 5000,
  PAINTING: 15000,
  ASSEMBLY: 10000,
};

export const DEFAULT_PRINTER_KW = 0.15;
