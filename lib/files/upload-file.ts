import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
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

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export async function saveUploadedModelFile(file: File) {
  if (file.size <= 0) {
    throw new UnsupportedFormatError("File model kosong.");
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new UnsupportedFormatError(
      "Ukuran file melebihi batas maksimum 20 MB."
    );
  }

  const ext = path.extname(file.name).toLowerCase();
  if (ext !== ".stl" && ext !== ".obj") {
    throw new UnsupportedFormatError(
      "Format file tidak didukung. Gunakan file .stl atau .obj."
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const mesh =
    ext === ".obj"
      ? parseObj(new TextDecoder("utf-8", { fatal: false }).decode(arrayBuffer))
      : parseStl(arrayBuffer);

  const volumeCm3 = computeVolumeCm3(mesh);
  const boundingBoxMm = computeBoundingBoxMm(mesh);
  const watertight = isWatertight(mesh);
  const warnings = watertight
    ? []
    : ["Mesh tidak watertight; estimasi volume mungkin memiliki deviasi."];

  const metadata: GeometryMetadata = {
    format: mesh.format,
    triangle_count: mesh.triangleCount,
    bounding_box_mm: boundingBoxMm,
    volume_cm3: volumeCm3,
    is_watertight: watertight,
    warnings,
  };

  const storedName = `${crypto.randomUUID()}${ext}`;
  const uploadsDir = path.resolve(process.cwd(), "public", "uploads");
  await fs.mkdir(uploadsDir, { recursive: true });
  await fs.writeFile(
    path.join(uploadsDir, storedName),
    Buffer.from(arrayBuffer)
  );

  const created = await db.modelFile.create({
    data: {
      original_name: file.name,
      storage_path: `/uploads/${storedName}`,
      file_format: mesh.format,
      size_bytes: file.size,
      geometry_metadata: metadata as unknown as Prisma.InputJsonValue,
    },
  });

  return {
    file_id: created.id,
    original_name: created.original_name,
    file_format: created.file_format,
    size_bytes: created.size_bytes,
    uploaded_at: created.uploaded_at.toISOString(),
  };
}
