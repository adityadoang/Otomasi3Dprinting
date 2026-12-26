import { tool } from "ai";
import { z } from "zod";
import { recommendFilament } from "@/lib/estimation/filament-advisor";

export const recommendFilamentMaterial = tool({
  description:
    "Merekomendasikan jenis filamen (PLA, PETG, ABS, atau RESIN_STD) berdasarkan fungsi penggunaan objek, lingkungan (indoor/outdoor/panas), beban mekanis, dan prioritas detail. Hasilnya saran untuk penjual, tidak mengubah bahan pesanan.",
  inputSchema: z.object({
    use_case: z
      .string()
      .min(2)
      .max(500)
      .describe(
        "Deskripsi singkat fungsi objek dari pengguna, misal 'bracket dinding outdoor' atau 'pajangan meja indoor'."
      ),
    environment: z
      .enum(["indoor", "outdoor", "high_heat"])
      .optional()
      .describe("Lingkungan penggunaan objek."),
    mechanical_load: z
      .enum(["low", "medium", "high"])
      .optional()
      .describe("Perkiraan beban mekanis/benturan yang diterima objek."),
    detail_priority: z
      .enum(["standard", "high"])
      .optional()
      .describe("Pilih 'high' bila objek adalah miniatur/figur berdetail halus."),
  }),
  execute: async (input) => recommendFilament(input),
});
