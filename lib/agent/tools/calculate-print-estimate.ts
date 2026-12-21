import { tool } from "ai";
import { z } from "zod";
import { getFilamentProfile } from "@/lib/estimation/filament-profile";
import { withReserve } from "@/lib/pricing/price-reserve";
import { loadPricingSettings } from "@/lib/pricing/settings";
import { estimateWithSlicer } from "@/lib/slicing/slicer-adapter";

export const calculatePrintEstimate = tool({
  description:
    "Menghitung gramasi filamen dan durasi cetak dari volume model, persentase infill, wall loops, material, dan jumlah unit (memakai CLI slicer bila tersedia, atau fallback berbasis volume & densitas). max_filament_grams dan max_print_minutes sudah termasuk cadangan.",
  inputSchema: z.object({
    volume_cm3: z.number().positive(),
    material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]),
    infill_percent: z.number().int().min(10).max(100).default(20),
    wall_loops: z.number().int().min(1).max(6).default(2),
    quantity: z.number().int().min(1).max(500),
    is_watertight: z.boolean().optional(),
  }),
  execute: async (input) => {
    try {
      const profile = await getFilamentProfile(input.material_code);
      if (!profile) {
        return {
          error: {
            code: "VALIDATION_ERROR",
            message: `Profil material ${input.material_code} tidak ditemukan di database.`,
          },
        };
      }

      const confidence =
        input.is_watertight === false
          ? "medium"
          : input.is_watertight === true
            ? "high"
            : "high";

      const estimate = await estimateWithSlicer({
        volume_cm3: input.volume_cm3,
        material_code: input.material_code,
        infill_percent: input.infill_percent,
        wall_loops: input.wall_loops,
        quantity: input.quantity,
        profile,
        confidence,
      });
      const { price_reserve_percent } = await loadPricingSettings();
      return { ...estimate, ...withReserve(estimate, price_reserve_percent) };
    } catch (err: unknown) {
      return {
        error: {
          code: "DB_UNAVAILABLE",
          message:
            err instanceof Error
              ? err.message
              : "Gagal mengambil profil material.",
        },
      };
    }
  },
});
