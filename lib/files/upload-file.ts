import path from "node:path";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES, UnsupportedFormatError } from "@/lib/errors";
import {
  computeBoundingBoxMm,
  computeVolumeCm3,
  isWatertight,
} from "@/lib/geometry/mesh-metrics";
import { parseObj } from "@/lib/geometry/obj-parser";
import { parseStl } from "@/lib/geometry/stl-parser";
import { computeSilhouette } from "@/lib/geometry/silhouette";
import type { GeometryMetadata, ParsedMesh } from "@/lib/geometry/types";
import { newStoredName, readFileByName, saveFile, toStoredUrl } from "@/lib/storage";
import { MAX_UPLOAD_BYTES } from "./limits";

function resolveModelExt(filename: string): ".stl" | ".obj" {
  const ext = path.extname(filename).toLowerCase();
  if (ext !== ".stl" && ext !== ".obj") {
    throw new UnsupportedFormatError(
      "Format file tidak didukung. Gunakan file .stl atau .obj."
    );
  }
  return ext;
}

function assertSize(size: number) {
  if (size <= 0) {
    throw new UnsupportedFormatError("File model kosong.");
  }
  if (size > MAX_UPLOAD_BYTES) {
    throw new UnsupportedFormatError(
      "Ukuran file melebihi batas maksimum 20 MB."
    );
  }
}

export async function saveUploadedModelFile(file: File, userId: string) {
  assertSize(file.size);
  const ext = resolveModelExt(file.name);
  const data = Buffer.from(await file.arrayBuffer());
  const geometry = measureModel(data, ext);
  const storagePath = await saveFile(newStoredName(ext), data);
  return createModelFile(
    file.name,
    storagePath,
    data.byteLength,
    geometry,
    userId
  );
}

/** Mencatat model yang sudah diunggah browser langsung ke Vercel Blob. */
export async function registerStoredModelFile(
  storedName: string,
  originalName: string,
  userId: string
) {
  const ext = resolveModelExt(storedName);
  const taken = await db.modelFile.count({
    where: { storage_path: toStoredUrl(storedName) },
  });
  if (taken > 0) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      "File yang diunggah tidak ditemukan di penyimpanan.",
      404
    );
  }
  const data = await readFileByName(storedName);
  if (!data) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      "File yang diunggah tidak ditemukan di penyimpanan.",
      404
    );
  }
  assertSize(data.byteLength);
  const geometry = measureModel(data, ext);
  return createModelFile(
    originalName,
    toStoredUrl(storedName),
    data.byteLength,
    geometry,
    userId
  );
}

export function parseModel(data: Buffer, ext: ".stl" | ".obj"): ParsedMesh {
  return ext === ".obj"
    ? parseObj(data.toString("utf8"))
    : parseStl(
        data.buffer.slice(
          data.byteOffset,
          data.byteOffset + data.byteLength
        ) as ArrayBuffer
      );
}

export function measureModel(
  data: Buffer,
  ext: ".stl" | ".obj"
): GeometryMetadata {
  return measureMesh(parseModel(data, ext));
}

export function measureMesh(mesh: ParsedMesh): GeometryMetadata {
  const volumeCm3 = computeVolumeCm3(mesh);
  const boundingBoxMm = computeBoundingBoxMm(mesh);
  const watertight = isWatertight(mesh);
  const warnings = watertight
    ? []
    : ["Mesh tidak watertight; estimasi volume mungkin memiliki deviasi."];

  return {
    format: mesh.format,
    triangle_count: mesh.triangleCount,
    bounding_box_mm: boundingBoxMm,
    volume_cm3: volumeCm3,
    is_watertight: watertight,
    warnings,
    silhouette: computeSilhouette(mesh),
  };
}

async function createModelFile(
  originalName: string,
  storagePath: string,
  sizeBytes: number,
  geometry: GeometryMetadata,
  userId: string
) {
  const created = await db.modelFile.create({
    data: {
      original_name: originalName,
      storage_path: storagePath,
      file_format: geometry.format,
      size_bytes: sizeBytes,
      geometry_metadata: geometry as unknown as Prisma.InputJsonValue,
      uploaded_by_id: userId,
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
