import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import type { AgentRunContext } from "./context";
import { compileAndSaveScultaModel } from "@/lib/sculta/generate-model";

export const createGenerate3dModelTool = (run: AgentRunContext) =>
  tool({
  description:
    "Membuat file model 3D .stl yang watertight beserta pratinjau PNG menggunakan bahasa deklaratif Sculta-Pipe (wrong-nebula/sculta) dari deskripsi pesanan apabila pesanan belum memiliki file 3D. Hasilnya otomatis ditautkan ke pesanan.",
  inputSchema: z.object({
    file_name: z
      .string()
      .min(2)
      .max(60)
      .describe("Nama file STL ringkas, misal 'bracket_dinding.stl'"),
    sculta_pipe: z
      .string()
      .min(10)
      .describe(
        "Kode Sculta-Pipe lengkap dalam satuan mm (awali dengan units(\"mm\") dan tugaskan part akhir ke variabel 'part')."
      ),
    reference_summary: z
      .string()
      .max(500)
      .optional()
      .describe("Ringkasan singkat spesifikasi bentuk yang dimodelkan."),
  }),
  execute: async (input) => {
    try {
      const saved = await compileAndSaveScultaModel({
        scultaPipe: input.sculta_pipe,
        originalName: input.file_name,
        referencePrompt: input.reference_summary ?? null,
      });

      await db.order.update({
        where: { id: run.orderId },
        data: { model_file_id: saved.file_id },
      });

      return {
        file_id: saved.file_id,
        file_name: saved.original_name,
        stl_url: saved.stl_url,
        preview_image_url: saved.preview_image_url,
        volume_cm3: saved.geometry_metadata.volume_cm3,
        bounding_box_mm: saved.geometry_metadata.bounding_box_mm,
        triangle_count: saved.geometry_metadata.triangle_count,
        is_watertight: saved.geometry_metadata.is_watertight,
        warnings: saved.geometry_metadata.warnings,
      };
    } catch (err: unknown) {
      return {
        error: {
          code: "VALIDATION_ERROR",
          message:
            err instanceof Error
              ? err.message
              : "Gagal mengompilasi skrip Sculta-Pipe menjadi model 3D.",
        },
      };
    }
  },
});
