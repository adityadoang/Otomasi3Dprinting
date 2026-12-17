import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { estimatePrint } from "@/lib/estimation/print-estimator";

describe("estimatePrint", () => {
  it("computes filament grams and print duration for 38.6 cm3 PLA, infill 20%, wall 2, qty 1", () => {
    // Manual verification:
    // effective_fill = min(1, 20/100 + 2 * 0.06) = 0.20 + 0.12 = 0.32
    // grams_per_unit = round2(38.6 * 0.32 * 1.24) = round2(15.31648) = 15.32 g
    // print_minutes_per_unit = ceil(15.32 * 0.45) + 10 = ceil(6.894) + 10 = 7 + 10 = 17 min
    const result = estimatePrint({
      volume_cm3: 38.6,
      material_code: "PLA",
      infill_percent: 20,
      wall_loops: 2,
      quantity: 1,
      profile: {
        material_code: "PLA",
        density_g_cm3: 1.24,
        time_factor_min_per_gram: 0.45,
        setup_overhead_min: 10,
        price_per_gram_idr: 185,
      },
    });

    expect(result.filament_grams_per_unit).toBe(15.32);
    expect(result.filament_grams_total).toBe(15.32);
    expect(result.print_minutes_per_unit).toBe(17);
    expect(result.print_minutes_total).toBe(17);
    expect(result.confidence).toBe("high");
  });

  it("scales total grams and minutes linearly with quantity and supports confidence override", () => {
    const result = estimatePrint({
      volume_cm3: 12.4,
      material_code: "PLA",
      infill_percent: 20,
      wall_loops: 2,
      quantity: 20,
      confidence: "medium",
      profile: {
        material_code: "PLA",
        density_g_cm3: 1.24,
        time_factor_min_per_gram: 0.45,
        setup_overhead_min: 10,
        price_per_gram_idr: 185,
      },
    });

    // effective_fill = 0.32 -> 12.4 * 0.32 * 1.24 = 4.92032 -> 4.92 g/unit -> 98.4 g total
    // minutes/unit = ceil(4.92 * 0.45) + 10 = ceil(2.214) + 10 = 13 -> 260 min total
    expect(result.filament_grams_per_unit).toBe(4.92);
    expect(result.filament_grams_total).toBe(98.4);
    expect(result.print_minutes_per_unit).toBe(13);
    expect(result.print_minutes_total).toBe(260);
    expect(result.confidence).toBe("medium");
  });

  it("has no @prisma/client import in print-estimator.ts", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "lib/estimation/print-estimator.ts"),
      "utf8"
    );
    expect(src).not.toMatch(/@prisma\/client/);
  });
});
