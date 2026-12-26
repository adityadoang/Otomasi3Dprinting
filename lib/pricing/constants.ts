export type PostProcessingType =
  | "NONE"
  | "BASIC_SANDING"
  | "PAINTING"
  | "ASSEMBLY";

export type PricingSettings = {
  electricity_tariff_idr_per_kwh: number;
  /** Batas tertinggi listrik per jam, termasuk pemanasan mesin. */
  electricity_ceiling_idr_per_hour: number;
  machine_depreciation_idr_per_hour: number;
  machine_ceiling_idr_per_hour: number;
  /** Tenaga operator menyiapkan dan melepas satu pesanan. */
  setup_fee_idr: number;
  setup_fee_ceiling_idr: number;
  failure_buffer_percent: number;
  failure_buffer_ceiling_percent: number;
  minimum_order_idr: number;
  price_rounding_idr: number;
  default_margin_percent: number;
  /** Cadangan berat dan waktu untuk harga maksimal. */
  price_reserve_percent: number;
  post_processing_basic_sanding_idr: number;
  post_processing_painting_idr: number;
  post_processing_assembly_idr: number;
};

export const POST_PROCESSING_LABOR_IDR: Record<PostProcessingType, number> = {
  NONE: 0,
  BASIC_SANDING: 5000,
  PAINTING: 15000,
  ASSEMBLY: 10000,
};

export const DEFAULT_PRICING_SETTINGS: PricingSettings = {
  electricity_tariff_idr_per_kwh: 1444.7,
  electricity_ceiling_idr_per_hour: 500,
  machine_depreciation_idr_per_hour: 3000,
  machine_ceiling_idr_per_hour: 4000,
  setup_fee_idr: 5000,
  setup_fee_ceiling_idr: 7500,
  failure_buffer_percent: 5,
  failure_buffer_ceiling_percent: 10,
  minimum_order_idr: 15000,
  price_rounding_idr: 500,
  default_margin_percent: 40,
  price_reserve_percent: 15,
  post_processing_basic_sanding_idr: POST_PROCESSING_LABOR_IDR.BASIC_SANDING,
  post_processing_painting_idr: POST_PROCESSING_LABOR_IDR.PAINTING,
  post_processing_assembly_idr: POST_PROCESSING_LABOR_IDR.ASSEMBLY,
};

export const DEFAULT_PRINTER_KW = 0.15;
