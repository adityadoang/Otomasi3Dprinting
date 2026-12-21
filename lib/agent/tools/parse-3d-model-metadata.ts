import path from "node:path";
import type { Prisma } from "@prisma/client";
import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { UnsupportedFormatError } from "@/lib/errors";
import { measureModel } from "@/lib/files/upload-file";
import { parseObj } from "@/lib/geometry/obj-parser";
import { evaluatePrintability } from "@/lib/geometry/printability-checker";
import { parseStl } from "@/lib/geometry/stl-parser";
import { readByStoragePath } from "@/lib/storage";

const cachedGeometrySchema = z.object({
  format: z.enum(["stl_ascii", "stl_binary", "obj"]).optional(),
  triangle_count: z.number().int().nonnegative(),
  bounding_box_mm: z.object({
    x: z.number(),
    y: z.number(),
    z: z.number(),
  }),
  volume_cm3: z.number(),
  is_watertight: z.boolean(),
  warnings: z.array(z.string()).optional(),
  printability: z.record(z.unknown()).optional(),
});

function buildWarnings(watertight: boolean): string[] {
  return watertight
    ? []
    : ["Mesh tidak watertight; estimasi volume mungkin memiliki deviasi."];
}

export const parse3dModelMetadata = tool({
  description:
    "Membaca file 3D yang telah diunggah (.stl atau .obj), menghitung volume (cm3), bounding box (mm), jumlah segitiga, dan status watertight.",
  inputSchema: z.object({
    file_id: z
      .string()
      .uuid()
      .describe("ID file yang diunggah ke tabel model_files"),
  }),
  execute: async (input) => {
    try {
      const modelFile = await db.modelFile.findUnique({
        where: { id: input.file_id },
      });

      if (!modelFile) {
        return {
          error: {
            code: "NOT_FOUND",
            message: `File model dengan ID ${input.file_id} tidak ditemukan.`,
          },
        };
      }

      if (modelFile.geometry_metadata) {
        const parsedCache = cachedGeometrySchema.safeParse(
          modelFile.geometry_metadata
        );
        if (parsedCache.success) {
          const cached = parsedCache.data;
          const format =
            cached.format ??
            (modelFile.file_format === "obj"
              ? "obj"
              : modelFile.file_format === "stl_binary"
                ? "stl_binary"
                : "stl_ascii");
          return {
            file_id: modelFile.id,
            format,
            triangle_count: cached.triangle_count,
            bounding_box_mm: cached.bounding_box_mm,
            volume_cm3: cached.volume_cm3,
            is_watertight: cached.is_watertight,
            warnings:
              cached.warnings ?? buildWarnings(cached.is_watertight),
            ...(cached.printability ? { printability: cached.printability } : {}),
          };
        }
      }

      const fileBuffer = await readByStoragePath(modelFile.storage_path);
      if (!fileBuffer) {
        return {
          error: {
            code: "NOT_FOUND",
            message: "File model tidak ditemukan di penyimpanan.",
          },
        };
      }

      const ext = path.extname(modelFile.original_name).toLowerCase();
      const resolvedExt =
        ext === ".obj" || modelFile.file_format === "obj" ? ".obj" : ".stl";
      const metadata = measureModel(fileBuffer, resolvedExt);

      const mesh =
        resolvedExt === ".obj"
          ? parseObj(fileBuffer.toString("utf8"))
          : parseStl(
              fileBuffer.buffer.slice(
                fileBuffer.byteOffset,
                fileBuffer.byteOffset + fileBuffer.byteLength
              ) as ArrayBuffer
            );
      const printability = evaluatePrintability({ mesh });
      const enriched = {
        ...metadata,
        warnings: printability.warnings,
        printability,
      };

      await db.modelFile.update({
        where: { id: modelFile.id },
        data: {
          file_format: enriched.format,
          geometry_metadata: enriched as unknown as Prisma.InputJsonValue,
        },
      });

      // Siluet hanya untuk gambar di layar; undefined tidak ikut ke LLM.
      return {
        file_id: modelFile.id,
        ...enriched,
        silhouette: undefined,
      };
    } catch (err: unknown) {
      if (err instanceof UnsupportedFormatError) {
        return {
          error: {
            code: "UNSUPPORTED_FORMAT",
            message: err.message,
          },
        };
      }
      return {
        error: {
          code: "UNSUPPORTED_FORMAT",
          message:
            err instanceof Error
              ? err.message
              : "Gagal memparsing file model 3D.",
        },
      };
    }
  },
});
