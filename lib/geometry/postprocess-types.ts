import type { BoundingBoxMm } from "./types";

export const DEFAULT_BUILD_PLATE_MM: BoundingBoxMm = {
  x: 256,
  y: 256,
  z: 256,
};

export const DEFAULT_MAX_TRIANGLES = 300_000;
export const DEFAULT_OVERHANG_ANGLE_DEG = 45;

function parsePositiveEnvNumber(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getBuildPlateMm(): BoundingBoxMm {
  return {
    x: parsePositiveEnvNumber("BUILD_PLATE_X_MM", DEFAULT_BUILD_PLATE_MM.x),
    y: parsePositiveEnvNumber("BUILD_PLATE_Y_MM", DEFAULT_BUILD_PLATE_MM.y),
    z: parsePositiveEnvNumber("BUILD_PLATE_Z_MM", DEFAULT_BUILD_PLATE_MM.z),
  };
}

export function getMaxTriangles(): number {
  return Math.max(
    1000,
    Math.round(parsePositiveEnvNumber("MESH_MAX_TRIANGLES", DEFAULT_MAX_TRIANGLES))
  );
}

export type TargetDimensionsInput = {
  width_mm?: number;
  depth_mm?: number;
  height_mm?: number;
  proportional?: boolean;
};

export type MeshRepairMetrics = {
  initial_is_watertight: boolean;
  final_is_watertight: boolean;
  is_winding_consistent: boolean;
  boundary_edges: number;
  non_manifold_edges: number;
  non_manifold_vertices: number;
  auto_repaired: boolean;
  repair_actions: string[];
  needs_remesh_or_thickening: boolean;
};

export type MeshDecimationMetrics = {
  decimated: boolean;
  method: string | null;
  triangles_before: number;
  triangles_after: number;
  max_triangles_cap: number;
};

export type OverhangAnalysis = {
  threshold_deg: number;
  overhang_area_percent: number;
  extreme_overhang_area_percent: number;
  needs_supports: boolean;
};

export type PrintabilityReport = {
  is_printable: boolean;
  processor: "python_trimesh" | "ts_fallback";
  warnings: string[];
  recommended_actions: string[];
  bounding_box_mm: BoundingBoxMm;
  build_plate_mm: BoundingBoxMm;
  exceeds_build_plate: boolean;
  triangle_count: number;
  volume_cm3: number;
  repair: MeshRepairMetrics;
  decimation: MeshDecimationMetrics;
  overhang: OverhangAnalysis;
};
