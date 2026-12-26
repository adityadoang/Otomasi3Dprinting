import { z } from "zod";

const componentAmount = z
  .number({ message: "Komponen harga harus berupa angka." })
  .int("Komponen harga harus bilangan bulat Rupiah.")
  .min(0, "Komponen harga tidak boleh minus.")
  .max(100_000_000, "Komponen harga terlalu besar.");

export const priceComponentsSchema = z.object({
  filament: componentAmount,
  electricity: componentAmount,
  machine_depreciation: componentAmount,
  // Penawaran lama belum punya biaya persiapan.
  setup: componentAmount.default(0),
  labor_post_processing: componentAmount,
  failure_buffer: componentAmount,
  margin: componentAmount,
});

export type PriceComponents = z.infer<typeof priceComponentsSchema>;

export function parsePriceComponents(raw: unknown): PriceComponents | null {
  const parsed = priceComponentsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function summarizePriceComponents(components: PriceComponents) {
  const hpp_idr =
    components.filament +
    components.electricity +
    components.machine_depreciation +
    components.setup +
    components.labor_post_processing +
    components.failure_buffer;
  const total = hpp_idr + components.margin;
  const margin_percent =
    hpp_idr > 0
      ? Math.min(999.99, Math.round((components.margin / hpp_idr) * 10000) / 100)
      : 0;

  return {
    hpp_idr,
    total,
    margin_percent,
    ceiling: {
      ...components,
      rounding: 0,
      total,
    },
  };
}
