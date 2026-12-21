import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  DEFAULT_OVERHANG_ANGLE_DEG,
  getBuildPlateMm,
  getMaxTriangles,
  type PrintabilityReport,
  type TargetDimensionsInput,
} from "./postprocess-types";
import {
  evaluatePrintability,
  scaleAndAlignStlMesh,
} from "./printability-checker";
import { computeSilhouette } from "./silhouette";
import { parseStl } from "./stl-parser";
import type { BoundingBoxMm, GeometryMetadata } from "./types";

const execFileAsync = promisify(execFile);

export type PostprocessStlParams = {
  stlBuffer: Buffer;
  targetDimensions?: TargetDimensionsInput;
  maxTriangles?: number;
  buildPlateMm?: BoundingBoxMm;
  overhangAngleDeg?: number;
  enableVoxelFallback?: boolean;
  preferPython?: boolean;
};

export type PostprocessStlResult = {
  stlBuffer: Buffer;
  geometryMetadata: GeometryMetadata;
  printability: PrintabilityReport;
};

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

async function runPythonPostprocessor(params: {
  stlBuffer: Buffer;
  targetDimensions?: TargetDimensionsInput;
  maxTriangles: number;
  buildPlateMm: BoundingBoxMm;
  overhangAngleDeg: number;
  enableVoxelFallback: boolean;
}): Promise<{ stlBuffer: Buffer; report: PrintabilityReport }> {
  const scriptPath = path.resolve(process.cwd(), "scripts", "mesh_postprocess.py");
  await fs.access(scriptPath);

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "printflow-mesh-"));
  const inputPath = path.join(tmpDir, "input.stl");
  const outputPath = path.join(tmpDir, "output.stl");

  try {
    await fs.writeFile(inputPath, params.stlBuffer);

    const args = [
      scriptPath,
      "--input",
      inputPath,
      "--output",
      outputPath,
      "--max-triangles",
      String(params.maxTriangles),
      "--build-plate",
      `${params.buildPlateMm.x},${params.buildPlateMm.y},${params.buildPlateMm.z}`,
      "--overhang-angle-deg",
      String(params.overhangAngleDeg),
      "--proportional",
      String(params.targetDimensions?.proportional ?? true),
      "--enable-voxel-fallback",
      String(params.enableVoxelFallback),
    ];

    if (params.targetDimensions?.width_mm && params.targetDimensions.width_mm > 0) {
      args.push("--width-mm", String(params.targetDimensions.width_mm));
    }
    if (params.targetDimensions?.depth_mm && params.targetDimensions.depth_mm > 0) {
      args.push("--depth-mm", String(params.targetDimensions.depth_mm));
    }
    if (params.targetDimensions?.height_mm && params.targetDimensions.height_mm > 0) {
      args.push("--height-mm", String(params.targetDimensions.height_mm));
    }

    const pythonBin = process.env.PYTHON_BIN?.trim() || "python";
    const { stdout } = await execFileAsync(pythonBin, args, {
      timeout: 60_000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });

    const report = JSON.parse(stdout.trim()) as PrintabilityReport;
    const outputStl = await fs.readFile(outputPath);
    if (outputStl.byteLength < 84) {
      throw new Error("Python post-processor returned an empty STL file.");
    }
    return { stlBuffer: outputStl, report };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function postprocessStlBuffer(
  params: PostprocessStlParams
): Promise<PostprocessStlResult> {
  const buildPlateMm = params.buildPlateMm ?? getBuildPlateMm();
  const maxTriangles = params.maxTriangles ?? getMaxTriangles();
  const overhangAngleDeg = params.overhangAngleDeg ?? DEFAULT_OVERHANG_ANGLE_DEG;
  const preferPython = params.preferPython ?? true;

  if (preferPython) {
    try {
      const pyResult = await runPythonPostprocessor({
        stlBuffer: params.stlBuffer,
        targetDimensions: params.targetDimensions,
        maxTriangles,
        buildPlateMm,
        overhangAngleDeg,
        enableVoxelFallback: params.enableVoxelFallback ?? false,
      });

      const parsedMesh = parseStl(toArrayBuffer(pyResult.stlBuffer));
      const geometryMetadata: GeometryMetadata = {
        format: parsedMesh.format,
        triangle_count: pyResult.report.triangle_count,
        bounding_box_mm: pyResult.report.bounding_box_mm,
        volume_cm3: pyResult.report.volume_cm3,
        is_watertight: pyResult.report.repair.final_is_watertight,
        warnings: pyResult.report.warnings,
        silhouette: computeSilhouette(parsedMesh),
        printability: pyResult.report,
      };

      return {
        stlBuffer: pyResult.stlBuffer,
        geometryMetadata,
        printability: pyResult.report,
      };
    } catch {
      // Fall back seamlessly to pure-TS analyzer/scaler when Python/trimesh is unavailable
    }
  }

  const parsedInitial = parseStl(toArrayBuffer(params.stlBuffer));
  const scaled = scaleAndAlignStlMesh(parsedInitial, params.targetDimensions);
  const report = evaluatePrintability({
    mesh: scaled.mesh,
    buildPlateMm,
    maxTriangles,
    overhangAngleDeg,
  });

  const geometryMetadata: GeometryMetadata = {
    format: scaled.mesh.format,
    triangle_count: report.triangle_count,
    bounding_box_mm: report.bounding_box_mm,
    volume_cm3: report.volume_cm3,
    is_watertight: report.repair.final_is_watertight,
    warnings: report.warnings,
    silhouette: computeSilhouette(scaled.mesh),
    printability: report,
  };

  return {
    stlBuffer: scaled.stlBuffer,
    geometryMetadata,
    printability: report,
  };
}
