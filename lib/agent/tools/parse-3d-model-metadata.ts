import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { UnsupportedFormatError } from "@/lib/errors";
import {
  computeBoundingBoxMm,
  computeVolumeCm3,
  isWatertight,
} from "@/lib/geometry/mesh-metrics";
import { parseObj } from "@/lib/geometry/obj-parser";
import { parseStl } from "@/lib/geometry/stl-parser";
import type { GeometryMetadata } from "@/lib/geometry/types";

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
});

function buildWarnings(watertight: boolean): string[] {
  return watertight
    ? []
    : ["Mesh tidak watertight; estimasi volume mungkin memiliki deviasi."];
}

function resolveSafePublicPath(storagePath: string): string | null {
  const publicDir = path.resolve(process.cwd(), "public");
  const relative = storagePath.replace(/^[/\\]+/, "");
  const fullPath = path.resolve(publicDir, relative);
  if (!fullPath.startsWith(publicDir + path.sep)) {
    return null;
  }
  return fullPath;
}

export const parse3dModelMetadata = tool({
  description:
    "Membaca file 3D yang telah diunggah (.stl atau .obj), menghitung volume (cm3), bounding box (mm), jumlah segitiga, dan status watertight.",
  parameters: z.object({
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
          };
        }
      }

      const fullPath = resolveSafePublicPath(modelFile.storage_path);
      if (!fullPath) {
        return {
          error: {
            code: "UNSUPPORTED_FORMAT",
            message: "Lokasi penyimpanan file model tidak valid.",
          },
        };
      }

      const fileBuffer = await fs.readFile(fullPath);
      const ext = path.extname(modelFile.original_name).toLowerCase();

      const mesh =
        ext === ".obj" || modelFile.file_format === "obj"
          ? parseObj(fileBuffer.toString("utf8"))
          : parseStl(
              fileBuffer.buffer.slice(
                fileBuffer.byteOffset,
                fileBuffer.byteOffset + fileBuffer.byteLength
              )
            );

      const volumeCm3 = computeVolumeCm3(mesh);
      const boundingBoxMm = computeBoundingBoxMm(mesh);
      const watertight = isWatertight(mesh);
      const warnings = buildWarnings(watertight);

      const metadata: GeometryMetadata = {
        format: mesh.format,
        triangle_count: mesh.triangleCount,
        bounding_box_mm: boundingBoxMm,
        volume_cm3: volumeCm3,
        is_watertight: watertight,
        warnings,
      };

      await db.modelFile.update({
        where: { id: modelFile.id },
        data: {
          file_format: mesh.format,
          geometry_metadata: metadata as unknown as Prisma.InputJsonValue,
        },
      });

      return {
        file_id: modelFile.id,
        ...metadata,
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
