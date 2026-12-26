import { describe, expect, it } from "vitest";
import {
  parsePriceComponents,
  priceComponentsSchema,
  summarizePriceComponents,
} from "@/lib/quotations/price-components";

describe("per-order price components", () => {
  it("menjumlah HPP dan total, data lama tanpa biaya persiapan dianggap 0", () => {
    const components = priceComponentsSchema.parse({
      filament: 10000,
      electricity: 2000,
      machine_depreciation: 5000,
      labor_post_processing: 5000,
      failure_buffer: 3000,
      margin: 10000,
    });

    const summary = summarizePriceComponents(components);
    expect(summary.hpp_idr).toBe(25000);
    expect(summary.total).toBe(35000);
    expect(summary.margin_percent).toBe(40);
    expect(components.setup).toBe(0);
    expect(summarizePriceComponents({ ...components, setup: 5000 }).hpp_idr).toBe(
      30000
    );
    expect(summary.ceiling).toEqual({
      ...components,
      rounding: 0,
      total: 35000,
    });
  });

  it("handles zero HPP without dividing by zero", () => {
    const summary = summarizePriceComponents({
      filament: 0,
      electricity: 0,
      machine_depreciation: 0,
      setup: 0,
      labor_post_processing: 0,
      failure_buffer: 0,
      margin: 5000,
    });
    expect(summary.hpp_idr).toBe(0);
    expect(summary.total).toBe(5000);
    expect(summary.margin_percent).toBe(0);
  });

  it("rejects negative, fractional, or incomplete component payloads", () => {
    expect(
      parsePriceComponents({
        filament: -100,
        electricity: 0,
        machine_depreciation: 0,
        labor_post_processing: 0,
        failure_buffer: 0,
        margin: 1000,
      })
    ).toBeNull();

    expect(
      parsePriceComponents({
        filament: 100.5,
        electricity: 0,
        machine_depreciation: 0,
        labor_post_processing: 0,
        failure_buffer: 0,
        margin: 1000,
      })
    ).toBeNull();

    expect(parsePriceComponents({ filament: 1000 })).toBeNull();
  });
});
