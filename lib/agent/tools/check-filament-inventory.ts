import type { MaterialCode } from "@prisma/client";
import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { formatGrams, MATERIAL_LABEL } from "@/lib/utils/labels";

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export const checkFilamentInventory = tool({
  description:
    "Memeriksa apakah stok filamen dengan material dan warna yang diminta mencukupi kebutuhan, termasuk margin cadangan 10%. Bila tidak, mengembalikan warna lain yang cukup beserta kode warnanya.",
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
      const free = (f: (typeof filaments)[number]) =>
        round2(Math.max(0, Number(f.stock_grams) - Number(f.reserved_grams)));

      const wanted = input.color_name.trim().toLowerCase();
      const matched = filaments.find(
        (f) => f.color_name.trim().toLowerCase() === wanted
      );
      const stock = matched ? free(matched) : 0;
      const available = stock >= requiredWithBuffer;
      const alternatives = available
        ? []
        : filaments.filter(
            (f) => f !== matched && free(f) >= requiredWithBuffer
          );

      const label = `${MATERIAL_LABEL[input.material_code]} ${matched?.color_name ?? input.color_name}`;
      const status = available
        ? `Stok ${label} ${formatGrams(stock)}, cukup untuk ${formatGrams(requiredWithBuffer)} termasuk cadangan 10%.`
        : matched
          ? `Stok ${label} tinggal ${formatGrams(stock)}, kurang ${formatGrams(requiredWithBuffer - stock)}.`
          : `Warna ${label} tidak ada di stok.`;
      const next = available
        ? ""
        : alternatives.length > 0
          ? ` Warna lain yang cukup: ${alternatives.map((f) => f.color_name).join(", ")}.`
          : " Tidak ada warna lain yang stoknya cukup.";

      return {
        available,
        matched_spool_id: matched?.id ?? null,
        stock_grams: stock,
        required_grams_with_buffer: requiredWithBuffer,
        shortfall_grams: available ? 0 : round2(requiredWithBuffer - stock),
        alternative_colors: alternatives.map((f) => ({
          color_name: f.color_name,
          color_hex: f.color_hex,
        })),
        recommendation: status + next,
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
