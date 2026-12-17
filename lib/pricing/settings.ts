import { db } from "@/lib/db";
import { DEFAULT_PRICING_SETTINGS, type PricingSettings } from "./constants";

function parseNumberSetting(
  map: Map<string, string>,
  key: string,
  fallback: number
): number {
  const raw = map.get(key);
  if (!raw) {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function loadPricingSettings(): Promise<PricingSettings> {
  const rows = await db.appSetting.findMany();
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return {
    electricity_tariff_idr_per_kwh: parseNumberSetting(
      map,
      "electricity_tariff_idr_per_kwh",
      DEFAULT_PRICING_SETTINGS.electricity_tariff_idr_per_kwh
    ),
    machine_depreciation_idr_per_hour: parseNumberSetting(
      map,
      "machine_depreciation_idr_per_hour",
      DEFAULT_PRICING_SETTINGS.machine_depreciation_idr_per_hour
    ),
    failure_buffer_percent: parseNumberSetting(
      map,
      "failure_buffer_percent",
      DEFAULT_PRICING_SETTINGS.failure_buffer_percent
    ),
    price_rounding_idr: parseNumberSetting(
      map,
      "price_rounding_idr",
      DEFAULT_PRICING_SETTINGS.price_rounding_idr
    ),
    default_margin_percent: parseNumberSetting(
      map,
      "default_margin_percent",
      DEFAULT_PRICING_SETTINGS.default_margin_percent
    ),
    price_reserve_percent: parseNumberSetting(
      map,
      "price_reserve_percent",
      DEFAULT_PRICING_SETTINGS.price_reserve_percent
    ),
  };
}
