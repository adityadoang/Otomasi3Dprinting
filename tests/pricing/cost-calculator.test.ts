import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRICING_SETTINGS } from "@/lib/pricing/constants";
import { calculateCost } from "@/lib/pricing/cost-calculator";
import { formatIdr, roundUpToMultiple } from "@/lib/utils/money";

describe("calculateCost and IDR rounding", () => {
  it("calculates HPP and rounded_price_idr for 48.6g PLA, 310 min, NONE, margin 40%", () => {
    // Manual verification (price_per_gram_idr = 165 IDR for eSUN PLA Merah):
    // filament = round(48.6 * 165) = round(8019) = 8019
    // electricity = round((310 / 60) * 0.15 * 1444.7) = round(1119.6425) = 1120
    // machine_depreciation = round((310 / 60) * 3000) = round(15500) = 15500
    // labor_post_processing = 0
    // subtotal = 8019 + 1120 + 15500 + 0 = 24639
    // failure_buffer = round(24639 * 0.05) = round(1231.95) = 1232
    // hpp_idr = 24639 + 1232 = 25871
    // suggested_price_idr = round(25871 * 1.4) = round(36219.4) = 36219
    // rounded_price_idr = ceil(36219 / 500) * 500 = 36500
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
      labor_post_processing: 0,
      failure_buffer: 1232,
    });
    expect(result.hpp_idr).toBe(25871);
    expect(result.suggested_price_idr).toBe(36219);
    expect(result.rounded_price_idr).toBe(36500);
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

    // filament = 4000, electricity = 300, depreciation = 4000, labor = 25000
    // subtotal = 33300, failure_buffer = 3330, hpp = 36630
    // suggested = round(36630 * 1.25) = 45788 -> rounded to 1000 = 46000
    expect(result.cost_breakdown_idr.labor_post_processing).toBe(25000);
    expect(result.hpp_idr).toBe(36630);
    expect(result.rounded_price_idr).toBe(46000);
  });

  it("has no @prisma/client import in cost-calculator.ts", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "lib/pricing/cost-calculator.ts"),
      "utf8"
    );
    expect(src).not.toMatch(/@prisma\/client/);
  });
});
