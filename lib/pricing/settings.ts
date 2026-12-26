import { z } from "zod";
import { db } from "@/lib/db";
import { DEFAULT_PRICING_SETTINGS, type PricingSettings } from "./constants";
import { ratesFor } from "./cost-calculator";

const rupiah = (label: string, max: number) =>
  z
    .number({ message: `${label} harus berupa angka.` })
    .finite()
    .min(0, `${label} minimal Rp0.`)
    .max(max, `${label} terlalu besar.`);
const wholeRupiah = (label: string, max: number) =>
  rupiah(label, max).int(`${label} harus bilangan bulat.`);
const percent = (label: string, max: number) =>
  z
    .number({ message: `${label} harus berupa angka.` })
    .finite()
    .min(0, `${label} minimal 0%.`)
    .max(max, `${label} maksimal ${max}%.`);

export const pricingSettingsSchema = z
  .object({
    electricity_tariff_idr_per_kwh: rupiah("Tarif listrik", 100_000),
    electricity_ceiling_idr_per_hour: rupiah("Listrik tertinggi", 100_000),
    machine_depreciation_idr_per_hour: rupiah("Biaya mesin", 1_000_000),
    machine_ceiling_idr_per_hour: rupiah("Biaya mesin tertinggi", 1_000_000),
    setup_fee_idr: wholeRupiah("Biaya persiapan", 10_000_000),
    setup_fee_ceiling_idr: wholeRupiah("Biaya persiapan tertinggi", 10_000_000),
    failure_buffer_percent: percent("Cadangan gagal", 100),
    failure_buffer_ceiling_percent: percent("Cadangan gagal tertinggi", 100),
    minimum_order_idr: wholeRupiah("Harga minimum", 10_000_000),
    price_rounding_idr: z
      .number({ message: "Pembulatan harga harus berupa angka." })
      .int("Pembulatan harga harus bilangan bulat.")
      .min(1, "Pembulatan harga minimal Rp1.")
      .max(100_000, "Pembulatan harga terlalu besar."),
    default_margin_percent: percent("Margin", 500),
    price_reserve_percent: percent("Cadangan berat dan waktu", 100),
    post_processing_basic_sanding_idr: wholeRupiah("Biaya amplas", 10_000_000),
    post_processing_painting_idr: wholeRupiah("Biaya cat", 10_000_000),
    post_processing_assembly_idr: wholeRupiah("Biaya rakit", 10_000_000),
  })
  .superRefine((value, ctx) => {
    const normal = ratesFor(value, "normal");
    const pairs: [keyof PricingSettings, number, string][] = [
      [
        "electricity_ceiling_idr_per_hour",
        Math.floor(normal.electricity_per_hour),
        "Listrik tertinggi",
      ],
      [
        "machine_ceiling_idr_per_hour",
        normal.machine_per_hour,
        "Biaya mesin tertinggi",
      ],
      ["setup_fee_ceiling_idr", normal.setup_fee, "Biaya persiapan tertinggi"],
      [
        "failure_buffer_ceiling_percent",
        normal.failure_percent,
        "Cadangan gagal tertinggi",
      ],
    ];
    for (const [key, floor, label] of pairs) {
      if (value[key] < floor) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${label} tidak boleh di bawah angka normalnya.`,
        });
      }
    }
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
    key: "electricity_ceiling_idr_per_hour",
    description: "Listrik tertinggi per jam, termasuk pemanasan",
  },
  {
    key: "machine_depreciation_idr_per_hour",
    description: "Depresiasi mesin per jam",
  },
  {
    key: "machine_ceiling_idr_per_hour",
    description: "Biaya mesin tertinggi per jam",
  },
  {
    key: "setup_fee_idr",
    description: "Biaya persiapan operator per pesanan",
  },
  {
    key: "setup_fee_ceiling_idr",
    description: "Biaya persiapan tertinggi per pesanan",
  },
  {
    key: "failure_buffer_percent",
    description: "Cadangan kegagalan cetak",
  },
  {
    key: "failure_buffer_ceiling_percent",
    description: "Cadangan kegagalan cetak tertinggi",
  },
  {
    key: "minimum_order_idr",
    description: "Harga minimum per pesanan",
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

/** Kunci yang belum ada di database memakai angka bawaan. */
export async function loadPricingSettings(): Promise<PricingSettings> {
  const rows = await db.appSetting.findMany();
  const settings = { ...DEFAULT_PRICING_SETTINGS };
  for (const { key, value } of rows) {
    const parsed = value.trim() === "" ? Number.NaN : Number(value);
    if (key in settings && Number.isFinite(parsed)) {
      settings[key as keyof PricingSettings] = parsed;
    }
  }
  return settings;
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
