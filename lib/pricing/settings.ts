import { z } from "zod";
import { db } from "@/lib/db";
import { DEFAULT_PRICING_SETTINGS, type PricingSettings } from "./constants";

export const pricingSettingsSchema = z.object({
  electricity_tariff_idr_per_kwh: z
    .number()
    .finite()
    .min(0, "Tarif listrik minimal 0.")
    .max(100_000),
  machine_depreciation_idr_per_hour: z
    .number()
    .finite()
    .min(0, "Depresiasi mesin minimal 0.")
    .max(1_000_000),
  failure_buffer_percent: z
    .number()
    .finite()
    .min(0, "Cadangan gagal minimal 0%.")
    .max(100, "Cadangan gagal maksimal 100%."),
  price_rounding_idr: z
    .number()
    .int("Pembulatan harga harus bilangan bulat.")
    .min(1, "Pembulatan harga minimal Rp1.")
    .max(100_000),
  default_margin_percent: z
    .number()
    .finite()
    .min(0, "Margin minimal 0%.")
    .max(500, "Margin maksimal 500%."),
  price_reserve_percent: z
    .number()
    .finite()
    .min(0, "Cadangan harga maksimal minimal 0%.")
    .max(100, "Cadangan harga maksimal paling tinggi 100%."),
  post_processing_basic_sanding_idr: z
    .number()
    .int("Biaya amplas harus bilangan bulat.")
    .min(0)
    .max(10_000_000),
  post_processing_painting_idr: z
    .number()
    .int("Biaya cat harus bilangan bulat.")
    .min(0)
    .max(10_000_000),
  post_processing_assembly_idr: z
    .number()
    .int("Biaya rakit harus bilangan bulat.")
    .min(0)
    .max(10_000_000),
});

const SETTING_META: {
  key: keyof PricingSettings;
  description: string;
}[] = [
  {
    key: "electricity_tariff_idr_per_kwh",
    description: "Tarif listrik per kWh (rumah tangga)",
  },
  {
    key: "machine_depreciation_idr_per_hour",
    description: "Depresiasi mesin per jam",
  },
  {
    key: "failure_buffer_percent",
    description: "Cadangan kegagalan cetak",
  },
  {
    key: "price_rounding_idr",
    description: "Kelipatan pembulatan harga",
  },
  {
    key: "default_margin_percent",
    description: "Margin default",
  },
  {
    key: "price_reserve_percent",
    description: "Cadangan berat dan waktu untuk harga maksimal",
  },
  {
    key: "post_processing_basic_sanding_idr",
    description: "Biaya finishing amplas",
  },
  {
    key: "post_processing_painting_idr",
    description: "Biaya finishing cat",
  },
  {
    key: "post_processing_assembly_idr",
    description: "Biaya finishing rakit",
  },
];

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
    post_processing_basic_sanding_idr: parseNumberSetting(
      map,
      "post_processing_basic_sanding_idr",
      DEFAULT_PRICING_SETTINGS.post_processing_basic_sanding_idr
    ),
    post_processing_painting_idr: parseNumberSetting(
      map,
      "post_processing_painting_idr",
      DEFAULT_PRICING_SETTINGS.post_processing_painting_idr
    ),
    post_processing_assembly_idr: parseNumberSetting(
      map,
      "post_processing_assembly_idr",
      DEFAULT_PRICING_SETTINGS.post_processing_assembly_idr
    ),
  };
}

export async function savePricingSettings(
  input: PricingSettings
): Promise<PricingSettings> {
  await db.$transaction(
    SETTING_META.map(({ key, description }) =>
      db.appSetting.upsert({
        where: { key },
        create: {
          key,
          value: String(input[key]),
          description,
        },
        update: {
          value: String(input[key]),
          description,
        },
      })
    )
  );
  return loadPricingSettings();
}
