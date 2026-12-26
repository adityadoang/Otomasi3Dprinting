import { tool } from "ai";
import { z } from "zod";
import { getFilamentProfile } from "@/lib/estimation/filament-profile";
import { calculateCost } from "@/lib/pricing/cost-calculator";
import { loadPricingSettings } from "@/lib/pricing/settings";

export const calculatePrintingCost = tool({
  description:
    "Menghitung HPP (harga pokok produksi) dalam Rupiah bulat dan harga jual normal dari gramasi, durasi cetak, biaya persiapan, post-processing, dan margin studio. Harga maksimal memakai tarif tertinggi dan dihitung server saat create_pending_quotation.",
  inputSchema: z.object({
    filament_grams_total: z.number().positive(),
    material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]),
    color_name: z.string().min(1).max(50),
    print_minutes_total: z.number().int().positive(),
    post_processing: z
      .enum(["NONE", "BASIC_SANDING", "PAINTING", "ASSEMBLY"])
      .default("NONE"),
  }),
  execute: async (input) => {
    try {
      const [profile, settings] = await Promise.all([
        getFilamentProfile(input.material_code, input.color_name),
        loadPricingSettings(),
      ]);

      if (!profile) {
        return {
          error: {
            code: "VALIDATION_ERROR",
            message: `Profil harga material ${input.material_code} tidak ditemukan.`,
          },
        };
      }

      return calculateCost({
        filament_grams_total: input.filament_grams_total,
        price_per_gram_idr: profile.price_per_gram_idr,
        print_minutes_total: input.print_minutes_total,
        post_processing: input.post_processing,
        margin_percent: settings.default_margin_percent,
        settings,
      });
    } catch (err: unknown) {
      return {
        error: {
          code: "DB_UNAVAILABLE",
          message:
            err instanceof Error ? err.message : "Gagal menghitung biaya cetak.",
        },
      };
    }
  },
});
