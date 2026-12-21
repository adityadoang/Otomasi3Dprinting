import type { PrintabilityReport } from "./postprocess-types";

export type ModelFormat = "stl_ascii" | "stl_binary" | "obj";

export type ParsedMesh = {
  format: ModelFormat;
  vertices: Float64Array;
  triangleCount: number;
};

export type BoundingBoxMm = {
  x: number;
  y: number;
  z: number;
};

export type GeometryMetadata = {
  format: ModelFormat;
  triangle_count: number;
  bounding_box_mm: BoundingBoxMm;
  volume_cm3: number;
  is_watertight: boolean;
  warnings: string[];
  /** Lebar relatif tiap lapisan dari bawah ke atas; hanya untuk gambar. */
  silhouette?: number[];
  /** Laporan validasi, auto-repair, decimation, overhang, dan kelayakan cetak. */
  printability?: PrintabilityReport;
};
