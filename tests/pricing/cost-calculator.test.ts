import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRICING_SETTINGS } from "@/lib/pricing/constants";
import { calculateCost } from "@/lib/pricing/cost-calculator";
import { withReserve } from "@/lib/pricing/price-reserve";
import { pricingSettingsSchema } from "@/lib/pricing/settings";
import { formatIdr, roundUpToMultiple } from "@/lib/utils/money";

describe("calculateCost and IDR rounding", () => {
  it("calculates HPP and rounded_price_idr for 48.6g PLA, 310 min, NONE, margin 40%", () => {
    // Manual verification (price_per_gram_idr = 165 IDR for eSUN PLA Merah):
    // filament = round(48.6 * 165) = round(8019) = 8019
    // electricity = round((310 / 60) * 0.15 * 1444.7) = round(1119.6425) = 1120
    // machine_depreciation = round((310 / 60) * 3000) = round(15500) = 15500
    // setup = 5000, labor_post_processing = 0
    // subtotal = 8019 + 1120 + 15500 + 5000 = 29639
    // failure_buffer = round(29639 * 0.05) = round(1481.95) = 1482
    // hpp_idr = 29639 + 1482 = 31121
    // suggested_price_idr = round(31121 * 1.4) = round(43569.4) = 43569
    // rounded_price_idr = ceil(43569 / 500) * 500 = 44000
    const result = calculateCost({
      filament_grams_total: 48.6,
      price_per_gram_idr: 165,
      print_minutes_total: 310,
      post_processing: "NONE",
      margin_percent: 40,
      settings: DEFAULT_PRICING_SETTINGS,
    });

    expect(result.cost_breakdown_idr).toEqual({
      filament: 8019,
      electricity: 1120,
      machine_depreciation: 15500,
      setup: 5000,
      labor_post_processing: 0,
      failure_buffer: 1482,
    });
    expect(result.hpp_idr).toBe(31121);
    expect(result.suggested_price_idr).toBe(43569);
    expect(result.rounded_price_idr).toBe(44000);
    expect(result.rounded_price_idr % 500).toBe(0);

    for (const val of [
      result.cost_breakdown_idr.filament,
      result.cost_breakdown_idr.electricity,
      result.cost_breakdown_idr.machine_depreciation,
      result.cost_breakdown_idr.labor_post_processing,
      result.cost_breakdown_idr.failure_buffer,
      result.hpp_idr,
      result.suggested_price_idr,
      result.rounded_price_idr,
    ]) {
      expect(Number.isInteger(val)).toBe(true);
    }
  });

  it("formats IDR cleanly with dot thousands separator", () => {
    expect(formatIdr(615000)).toBe("Rp615.000");
    expect(roundUpToMultiple(614501, 500)).toBe(615000);
  });

  it("applies custom finishing labor and pricing weights from settings", () => {
    const result = calculateCost({
      filament_grams_total: 20,
      price_per_gram_idr: 200,
      print_minutes_total: 60,
      post_processing: "PAINTING",
      margin_percent: 25,
      settings: {
        ...DEFAULT_PRICING_SETTINGS,
        electricity_tariff_idr_per_kwh: 2000,
        machine_depreciation_idr_per_hour: 4000,
        failure_buffer_percent: 10,
        price_rounding_idr: 1000,
        post_processing_painting_idr: 25000,
      },
    });

    // filament = 4000, electricity = 300, depreciation = 4000, setup = 5000,
    // labor = 25000, subtotal = 38300, failure_buffer = 3830, hpp = 42130
    // suggested = round(42130 * 1.25) = 52663 -> rounded to 1000 = 53000
    expect(result.cost_breakdown_idr.labor_post_processing).toBe(25000);
    expect(result.hpp_idr).toBe(42130);
    expect(result.rounded_price_idr).toBe(53000);
  });

  const example = (grams: number, minutes: number) => {
    const base = {
      price_per_gram_idr: 185,
      post_processing: "NONE" as const,
      margin_percent: 40,
      settings: DEFAULT_PRICING_SETTINGS,
    };
    const reserve = withReserve(
      { filament_grams_total: grams, print_minutes_total: minutes },
      DEFAULT_PRICING_SETTINGS.price_reserve_percent
    );
    return {
      normal: calculateCost({
        ...base,
        filament_grams_total: grams,
        print_minutes_total: minutes,
      }).rounded_price_idr,
      ceiling: calculateCost({
        ...base,
        filament_grams_total: reserve.max_filament_grams,
        print_minutes_total: reserve.max_print_minutes,
        basis: "ceiling",
      }).rounded_price_idr,
    };
  };

  it("harga maksimal memakai tarif tertinggi, harga akhir memakai tarif normal", () => {
    // Tertinggi: 115 g x 185 = 21275, 357 menit listrik 2975, mesin 23800,
    // persiapan 7500, cadangan 10% 5555, HPP 61105, x1,4 = 85547 -> 86000.
    expect(example(100, 310)).toEqual({ normal: 59000, ceiling: 86000 });
  });

  it("cetakan sangat kecil memakai harga minimum", () => {
    expect(example(1, 15).normal).toBe(15000);
  });

  it("menolak pengaturan yang angka tertingginya di bawah normal", () => {
    expect(pricingSettingsSchema.safeParse(DEFAULT_PRICING_SETTINGS).success).toBe(
      true
    );
    for (const change of [
      { machine_ceiling_idr_per_hour: 2999 },
      { setup_fee_ceiling_idr: 4999 },
      { failure_buffer_ceiling_percent: 4 },
      { electricity_ceiling_idr_per_hour: 200 },
      { price_rounding_idr: 0 },
      { minimum_order_idr: Number.NaN },
    ]) {
      expect(
        pricingSettingsSchema.safeParse({ ...DEFAULT_PRICING_SETTINGS, ...change })
          .success
      ).toBe(false);
    }
  });

  it("has no @prisma/client import in cost-calculator.ts", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "lib/pricing/cost-calculator.ts"),
      "utf8"
    );
    expect(src).not.toMatch(/@prisma\/client/);
  });
});
