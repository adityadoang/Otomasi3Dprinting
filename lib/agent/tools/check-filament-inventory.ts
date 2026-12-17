import type { MaterialCode } from "@prisma/client";
import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export const checkFilamentInventory = tool({
  description:
    "Memeriksa apakah stok filamen dengan material dan warna yang diminta mencukupi kebutuhan, termasuk margin cadangan 10%.",
  inputSchema: z.object({
    material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]),
    color_name: z.string().min(1).max(50),
    required_grams: z.number().positive(),
  }),
  execute: async (input) => {
    try {
      const requiredWithBuffer = round2(input.required_grams * 1.1);
      const filaments = await db.filament.findMany({
        where: { material_code: input.material_code as MaterialCode },
        orderBy: { stock_grams: "desc" },
      });

      const normalizedColor = input.color_name.trim().toLowerCase();
      const matched = filaments.find(
        (f) => f.color_name.trim().toLowerCase() === normalizedColor
      );

      if (!matched) {
        const alternativeColors = filaments
          .filter(
            (f) =>
              Number(f.stock_grams) - Number(f.reserved_grams) >=
              requiredWithBuffer
          )
          .map((f) => f.color_name);

        return {
          available: false,
          matched_spool_id: null,
          stock_grams: 0,
          required_grams_with_buffer: requiredWithBuffer,
          shortfall_grams: requiredWithBuffer,
          alternative_colors: alternativeColors,
          recommendation:
            alternativeColors.length > 0
              ? `Warna ${input.color_name} untuk ${input.material_code} tidak tersedia. Warna alternatif yang mencukupi: ${alternativeColors.join(", ")}.`
              : `Stok ${input.material_code} warna ${input.color_name} tidak tersedia dan tidak ada warna alternatif yang mencukupi.`,
        };
      }

      const availableGrams = round2(
        Math.max(0, Number(matched.stock_grams) - Number(matched.reserved_grams))
      );
      const isAvailable = availableGrams >= requiredWithBuffer;
      const shortfallGrams = isAvailable
        ? 0
        : round2(requiredWithBuffer - availableGrams);

      const alternativeColors = isAvailable
        ? []
        : filaments
            .filter(
              (f) =>
                f.id !== matched.id &&
                Number(f.stock_grams) - Number(f.reserved_grams) >=
                  requiredWithBuffer
            )
            .map((f) => f.color_name);

      return {
        available: isAvailable,
        matched_spool_id: matched.id,
        stock_grams: availableGrams,
        required_grams_with_buffer: requiredWithBuffer,
        shortfall_grams: shortfallGrams,
        alternative_colors: alternativeColors,
        recommendation: isAvailable
          ? `Stok ${input.material_code} ${matched.color_name} tersedia ${availableGrams} g (cukup untuk kebutuhan ${requiredWithBuffer} g termasuk cadangan 10%).`
          : `Stok ${input.material_code} ${matched.color_name} kurang ${shortfallGrams} g.${
              alternativeColors.length > 0
                ? ` Alternatif tersedia: ${alternativeColors.join(", ")}.`
                : " Perlu restock sebelum produksi."
            }`,
      };
    } catch (err: unknown) {
      return {
        error: {
          code: "DB_UNAVAILABLE",
          message:
            err instanceof Error ? err.message : "Gagal memeriksa stok filamen.",
        },
      };
    }
  },
});
