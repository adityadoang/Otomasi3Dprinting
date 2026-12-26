import { describe, expect, it } from "vitest";
import { recommendFilament } from "@/lib/estimation/filament-advisor";
import { postprocessStlBuffer } from "@/lib/geometry/mesh-postprocessor";
import {
  encodeBinaryStl,
  evaluatePrintability,
} from "@/lib/geometry/printability-checker";
import type { ParsedMesh } from "@/lib/geometry/types";
import { compileScultaPipe } from "@/lib/sculta/engine";
import {
  estimateWithSlicer,
  parseGcodeEstimates,
} from "@/lib/slicing/slicer-adapter";

function makeBoxTriangles(
  sx: number,
  sy: number,
  sz: number,
  opts?: { omitLastTri?: boolean; flipFirstTri?: boolean }
): ParsedMesh {
  const x0 = 0;
  const x1 = sx;
  const y0 = 0;
  const y1 = sy;
  const z0 = 0;
  const z1 = sz;

  const p: Record<number, [number, number, number]> = {
    0: [x0, y0, z0],
    1: [x1, y0, z0],
    2: [x1, y1, z0],
    3: [x0, y1, z0],
    4: [x0, y0, z1],
    5: [x1, y0, z1],
    6: [x1, y1, z1],
    7: [x0, y1, z1],
  };

  // Outward-facing CCW triangles for a solid box
  const faces: Array<[number, number, number]> = [
    [0, 2, 1], [0, 3, 2], // bottom
    [4, 5, 6], [4, 6, 7], // top
    [0, 1, 5], [0, 5, 4], // front
    [2, 3, 7], [2, 7, 6], // back
    [0, 4, 7], [0, 7, 3], // left
    [1, 2, 6], [1, 6, 5], // right
  ];

  if (opts?.flipFirstTri) {
    faces[0] = [faces[0][0], faces[0][2], faces[0][1]];
  }
  const activeFaces = opts?.omitLastTri ? faces.slice(0, -1) : faces;
  const vertices = new Float64Array(activeFaces.length * 9);
  activeFaces.forEach(([a, b, c], idx) => {
    const base = idx * 9;
    vertices.set([...p[a], ...p[b], ...p[c]], base);
  });

  return {
    format: "stl_binary",
    vertices,
    triangleCount: activeFaces.length,
  };
}

function makeOpenSheetMesh(): ParsedMesh {
  const vertices = new Float64Array([
    0, 0, 5, 20, 0, 5, 20, 20, 5,
    0, 0, 5, 20, 20, 5, 0, 20, 5,
  ]);
  return {
    format: "stl_binary",
    vertices,
    triangleCount: 2,
  };
}

// Memuat trimesh pertama kali bisa lebih dari 5 detik.
describe("3D post-processing & validation pipeline", { timeout: 30_000 }, () => {
  it("repairs a box STL with a missing triangle hole and inverted normal via Python trimesh", async () => {
    const broken = makeBoxTriangles(20, 20, 20, {
      omitLastTri: true,
      flipFirstTri: true,
    });
    const brokenStl = encodeBinaryStl(broken);

    const result = await postprocessStlBuffer({
      stlBuffer: brokenStl,
      preferPython: true,
    });

    expect(result.printability.processor).toBe("python_trimesh");
    expect(result.printability.repair.initial_is_watertight).toBe(false);
    expect(result.printability.repair.final_is_watertight).toBe(true);
    expect(result.printability.repair.auto_repaired).toBe(true);
    expect(result.printability.is_printable).toBe(true);
    expect(result.printability.volume_cm3).toBeCloseTo(8, 1);
  });

  it("flags an unrepairable open single-sheet mesh as non-printable needing remesh/thickening", async () => {
    const openSheet = encodeBinaryStl(makeOpenSheetMesh());
    const result = await postprocessStlBuffer({
      stlBuffer: openSheet,
      preferPython: true,
      enableVoxelFallback: false,
    });

    expect(result.printability.repair.final_is_watertight).toBe(false);
    expect(result.printability.repair.needs_remesh_or_thickening).toBe(true);
    expect(result.printability.is_printable).toBe(false);
    expect(result.printability.recommended_actions.length).toBeGreaterThan(0);
  });

  it("decimates high-triangle meshes when exceeding maxTriangles cap", async () => {
    const highPoly = await compileScultaPipe(`
units("mm")
part = sphere(25, segs=40)
`);
    expect(highPoly.geometryMetadata.triangle_count).toBeGreaterThan(400);

    const result = await postprocessStlBuffer({
      stlBuffer: highPoly.stlBuffer,
      maxTriangles: 150,
      preferPython: true,
    });

    expect(result.printability.decimation.decimated).toBe(true);
    expect(result.printability.decimation.triangles_before).toBeGreaterThan(150);
    expect(result.printability.decimation.triangles_after).toBeLessThan(
      result.printability.decimation.triangles_before
    );
  });

  it("scales proportionally by height_mm and non-proportionally by explicit W/D/H mm", async () => {
    const boxStl = encodeBinaryStl(makeBoxTriangles(10, 20, 40));

    const proportional = await postprocessStlBuffer({
      stlBuffer: boxStl,
      targetDimensions: { height_mm: 80, proportional: true },
      preferPython: true,
    });
    expect(proportional.printability.bounding_box_mm.x).toBeCloseTo(20, 1);
    expect(proportional.printability.bounding_box_mm.y).toBeCloseTo(40, 1);
    expect(proportional.printability.bounding_box_mm.z).toBeCloseTo(80, 1);

    const explicit = await postprocessStlBuffer({
      stlBuffer: boxStl,
      targetDimensions: {
        width_mm: 60,
        depth_mm: 40,
        height_mm: 20,
        proportional: false,
      },
      preferPython: true,
    });
    expect(explicit.printability.bounding_box_mm.x).toBeCloseTo(60, 1);
    expect(explicit.printability.bounding_box_mm.y).toBeCloseTo(40, 1);
    expect(explicit.printability.bounding_box_mm.z).toBeCloseTo(20, 1);
  });

  it("detects oversized build plate violations and extreme overhangs", async () => {
    const oversized = makeBoxTriangles(300, 100, 50);
    const oversizedReport = evaluatePrintability({
      mesh: oversized,
      buildPlateMm: { x: 256, y: 256, z: 256 },
    });
    expect(oversizedReport.exceeds_build_plate).toBe(true);
    expect(oversizedReport.is_printable).toBe(false);
    expect(oversizedReport.warnings.some((w) => w.includes("build plate"))).toBe(true);

    // Inverted wide ledge (T-shape overhang far above build plate)
    const tShape = await compileScultaPipe(`
units("mm")
_stem = box(10, 10, 25, z0=0)
_top = box(60, 60, 5, z0=24)
part = _stem | add(_top)
`);
    const overhangRes = await postprocessStlBuffer({
      stlBuffer: tShape.stlBuffer,
      preferPython: true,
    });
    expect(overhangRes.printability.overhang.needs_supports).toBe(true);
    expect(overhangRes.printability.overhang.extreme_overhang_area_percent).toBeGreaterThan(2);
    expect(overhangRes.printability.warnings.some((w) => w.toLowerCase().includes("overhang"))).toBe(true);
  });

  it("parses PrusaSlicer/OrcaSlicer G-code comments and falls back to volume estimator when CLI is absent", async () => {
    const sampleGcode = `
; filament used [g] = 42.35
; estimated printing time (normal mode) = 2h 15m 20s
`;
    const parsed = parseGcodeEstimates(sampleGcode);
    expect(parsed.filamentGrams).toBe(42.35);
    expect(parsed.printMinutes).toBe(136);

    const estimate = await estimateWithSlicer({
      volume_cm3: 25,
      material_code: "PLA",
      infill_percent: 20,
      wall_loops: 2,
      quantity: 2,
      profile: {
        material_code: "PLA",
        density_g_cm3: 1.24,
        time_factor_min_per_gram: 2.5,
        setup_overhead_min: 10,
        price_per_gram_idr: 175,
      },
    });
    expect(estimate.source).toBe("volume_fallback");
    expect(estimate.filament_grams_per_unit).toBeGreaterThan(0);
    expect(estimate.print_minutes_total).toBeGreaterThan(0);
  });

  it("recommends appropriate filaments based on object use case rules", () => {
    expect(
      recommendFilament({ use_case: "pajangan meja indoor sederhana" })
        .recommended_material
    ).toBe("PLA");
    expect(
      recommendFilament({ use_case: "bracket dinding outdoor tahan hujan" })
        .recommended_material
    ).toBe("PETG");
    expect(
      recommendFilament({ use_case: "casing otomotif tahan panas suhu tinggi" })
        .recommended_material
    ).toBe("ABS");
    expect(
      recommendFilament({ use_case: "miniatur figur karakter detail sangat halus" })
        .recommended_material
    ).toBe("RESIN_STD");
  });
});
