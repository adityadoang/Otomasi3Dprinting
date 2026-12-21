import fs from "node:fs/promises";
import path from "node:path";
import { loadSculta, type ScultaEngine } from "sculta-3d";
import { AppError, ERROR_CODES } from "@/lib/errors";
import {
  computeBoundingBoxMm,
  computeVolumeCm3,
  isWatertight,
} from "@/lib/geometry/mesh-metrics";
import { parseStl } from "@/lib/geometry/stl-parser";
import { computeSilhouette } from "@/lib/geometry/silhouette";
import type { GeometryMetadata } from "@/lib/geometry/types";

const globalForSculta = globalThis as unknown as {
  scultaEnginePromise?: Promise<ScultaEngine>;
};

async function getScultaEngine(): Promise<ScultaEngine> {
  if (!globalForSculta.scultaEnginePromise) {
    globalForSculta.scultaEnginePromise = (async () => {
      const wasmPath = path.resolve(
        process.cwd(),
        "node_modules",
        "sculta-3d",
        "wasm",
        "sculta.wasm"
      );
      const wasmBytes = await fs.readFile(wasmPath);
      return loadSculta(new Uint8Array(wasmBytes));
    })();
  }
  return globalForSculta.scultaEnginePromise;
}

export type ScultaLintSummary = {
  clean: boolean;
  findingsCount: number;
  disjointPairs: number;
  text: string;
  critique: string | null;
};

export type CompiledScultaResult = {
  stlBuffer: Buffer;
  glbBuffer: Buffer | null;
  previewPngBuffer: Buffer | null;
  geometryMetadata: GeometryMetadata;
  partNames: string[];
  elapsedMs: number;
  lint: ScultaLintSummary;
  observationText: string;
};

export async function compileScultaPipe(
  scultaPipe: string
): Promise<CompiledScultaResult> {
  const trimmed = scultaPipe.trim();
  if (!trimmed) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Skrip Sculta-Pipe tidak boleh kosong.",
      400
    );
  }

  const engine = await getScultaEngine();
  const session = engine.createSession();

  try {
    session.setUnit("mm");
    let observation = session.eval(trimmed, {
      strict: true,
      unit: "mm",
    });

    if (!observation.ok && observation.text.includes("SCULTA_BOOLEAN_APPROXIMATE")) {
      session.tx("reset");
      session.setUnit("mm");
      observation = session.eval(trimmed, {
        strict: false,
        unit: "mm",
      });
    }

    if (!observation.ok) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        `Skrip Sculta-Pipe gagal dievaluasi: ${observation.text || "Error geometri."}`,
        400
      );
    }

    const partNames = Object.keys(observation.parts);
    if (partNames.length === 0) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Skrip Sculta-Pipe tidak menghasilkan part 3D (pastikan minimal satu variabel part tanpa awalan '_' dibuat).",
        400
      );
    }

    const stlBytes = session.exportSceneBytes("stl");
    if (!stlBytes || stlBytes.byteLength < 84) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Sculta gagal mengekspor geometri ke format STL.",
        400
      );
    }

    const stlBuffer = Buffer.from(stlBytes);
    const parsedMesh = parseStl(
      stlBuffer.buffer.slice(
        stlBuffer.byteOffset,
        stlBuffer.byteOffset + stlBuffer.byteLength
      )
    );

    const volumeCm3 = computeVolumeCm3(parsedMesh);
    const boundingBoxMm = computeBoundingBoxMm(parsedMesh);
    const watertight = isWatertight(parsedMesh);

    if (volumeCm3 <= 0) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Volume model 3D hasil Sculta bernilai 0 cm3.",
        400
      );
    }

    let glbBuffer: Buffer | null = null;
    try {
      const glbBytes = session.exportSceneBytes("glb");
      if (glbBytes && glbBytes.byteLength >= 12) {
        glbBuffer = Buffer.from(glbBytes);
      }
    } catch {
      glbBuffer = null;
    }

    let previewPngBuffer: Buffer | null = null;
    try {
      const pngBytes = session.exportScenePngBytes(512, "quad");
      if (pngBytes && pngBytes.byteLength > 0) {
        previewPngBuffer = Buffer.from(pngBytes);
      }
    } catch {
      previewPngBuffer = null;
    }

    let lint: ScultaLintSummary = {
      clean: true,
      findingsCount: 0,
      disjointPairs: 0,
      text: "OK lint: unavailable",
      critique: null,
    };
    try {
      const lintReport = session.lint();
      const disjointPairs = lintReport.contacts.filter(
        (c) => c.kind === "Disjoint"
      ).length;
      lint = {
        clean: lintReport.clean,
        findingsCount: lintReport.findings.length,
        disjointPairs,
        text: lintReport.text,
        critique: lintReport.critique,
      };
    } catch {
      // Keep default lint summary if WASM lint fails on a specific mesh
    }

    const warnings = [...observation.warnings];
    if (!watertight) {
      warnings.push(
        "Mesh tidak watertight; estimasi volume mungkin memiliki deviasi."
      );
    }

    return {
      stlBuffer,
      glbBuffer,
      previewPngBuffer,
      partNames,
      elapsedMs: Math.round(observation.elapsed_ms),
      lint,
      observationText: observation.text,
      geometryMetadata: {
        format: parsedMesh.format,
        triangle_count: parsedMesh.triangleCount,
        bounding_box_mm: boundingBoxMm,
        volume_cm3: volumeCm3,
        is_watertight: watertight,
        warnings,
        silhouette: computeSilhouette(parsedMesh),
      },
    };
  } catch (err: unknown) {
    if (err instanceof AppError) {
      throw err;
    }
    const message =
      err instanceof Error ? err.message : "Gagal mengompilasi skrip Sculta.";
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, message, 400);
  } finally {
    session.free();
  }
}
