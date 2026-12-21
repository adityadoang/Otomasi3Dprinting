import {
  computeBoundingBoxMm,
  computeVolumeCm3,
} from "./mesh-metrics";
import {
  DEFAULT_OVERHANG_ANGLE_DEG,
  getBuildPlateMm,
  getMaxTriangles,
  type MeshDecimationMetrics,
  type MeshRepairMetrics,
  type OverhangAnalysis,
  type PrintabilityReport,
  type TargetDimensionsInput,
} from "./postprocess-types";
import type { BoundingBoxMm, ParsedMesh } from "./types";

function quantizeVertexKey(x: number, y: number, z: number): string {
  return `${Math.round(x * 1e6)},${Math.round(y * 1e6)},${Math.round(z * 1e6)}`;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export type TopologyAnalysis = {
  is_watertight: boolean;
  is_winding_consistent: boolean;
  boundary_edges: number;
  non_manifold_edges: number;
  non_manifold_vertices: number;
};

export function analyzeMeshTopology(mesh: ParsedMesh): TopologyAnalysis {
  if (mesh.triangleCount < 4) {
    return {
      is_watertight: false,
      is_winding_consistent: false,
      boundary_edges: mesh.triangleCount * 3,
      non_manifold_edges: 0,
      non_manifold_vertices: 0,
    };
  }

  const v = mesh.vertices;
  const vertexIds = new Map<string, number>();
  let nextVertexId = 0;

  const getVertexId = (offset: number): number => {
    const key = quantizeVertexKey(v[offset], v[offset + 1], v[offset + 2]);
    const existing = vertexIds.get(key);
    if (existing !== undefined) return existing;
    const id = nextVertexId++;
    vertexIds.set(key, id);
    return id;
  };

  const undirectedCounts = new Map<string, number>();
  const directedCounts = new Map<string, number>();
  const nonManifoldVerts = new Set<number>();
  let hasDegenerate = false;

  for (let i = 0; i < mesh.triangleCount; i++) {
    const base = i * 9;
    const a = getVertexId(base);
    const b = getVertexId(base + 3);
    const c = getVertexId(base + 6);

    if (a === b || b === c || c === a) {
      hasDegenerate = true;
      continue;
    }

    const edges: [number, number][] = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, w] of edges) {
      const dirKey = `${u}->${w}`;
      directedCounts.set(dirKey, (directedCounts.get(dirKey) ?? 0) + 1);

      const uKey = u < w ? `${u}:${w}` : `${w}:${u}`;
      undirectedCounts.set(uKey, (undirectedCounts.get(uKey) ?? 0) + 1);
    }
  }

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;

  for (const [uKey, count] of undirectedCounts.entries()) {
    if (count === 1) {
      boundaryEdges++;
    } else if (count > 2) {
      nonManifoldEdges++;
      const [uStr, wStr] = uKey.split(":");
      nonManifoldVerts.add(Number(uStr));
      nonManifoldVerts.add(Number(wStr));
    }
  }

  let isWindingConsistent = !hasDegenerate;
  if (isWindingConsistent) {
    for (const [dirKey, count] of directedCounts.entries()) {
      if (count > 1) {
        isWindingConsistent = false;
        break;
      }
      const [u, w] = dirKey.split("->");
      const reverseCount = directedCounts.get(`${w}->${u}`) ?? 0;
      const undirected = undirectedCounts.get(
        Number(u) < Number(w) ? `${u}:${w}` : `${w}:${u}`
      );
      if (undirected === 2 && reverseCount !== 1) {
        isWindingConsistent = false;
        break;
      }
    }
  }

  const isWatertight =
    !hasDegenerate &&
    boundaryEdges === 0 &&
    nonManifoldEdges === 0 &&
    isWindingConsistent;

  return {
    is_watertight: isWatertight,
    is_winding_consistent: isWindingConsistent,
    boundary_edges: boundaryEdges,
    non_manifold_edges: nonManifoldEdges,
    non_manifold_vertices: nonManifoldVerts.size,
  };
}

export function analyzeOverhangs(
  mesh: ParsedMesh,
  thresholdDeg = DEFAULT_OVERHANG_ANGLE_DEG
): OverhangAnalysis {
  const v = mesh.vertices;
  let totalArea = 0;
  let overhangArea = 0;
  let extremeArea = 0;

  const warnNz = -Math.sin((thresholdDeg * Math.PI) / 180);
  const extremeNz = -Math.sin((60 * Math.PI) / 180);

  for (let i = 0; i < mesh.triangleCount; i++) {
    const base = i * 9;
    const ax = v[base];
    const ay = v[base + 1];
    const az = v[base + 2];
    const bx = v[base + 3];
    const by = v[base + 4];
    const bz = v[base + 5];
    const cx = v[base + 6];
    const cy = v[base + 7];
    const cz = v[base + 8];

    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;

    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const crossLen = Math.hypot(nx, ny, nz);
    if (crossLen <= 1e-12) continue;

    const area = crossLen * 0.5;
    totalArea += area;

    // Exclude faces sitting flat on the build plate (max Z <= 0.5 mm)
    const maxZ = Math.max(az, bz, cz);
    if (maxZ <= 0.5) continue;

    const nzNorm = nz / crossLen;
    if (nzNorm < warnNz) {
      overhangArea += area;
    }
    if (nzNorm < extremeNz) {
      extremeArea += area;
    }
  }

  if (totalArea <= 1e-9) {
    return {
      threshold_deg: thresholdDeg,
      overhang_area_percent: 0,
      extreme_overhang_area_percent: 0,
      needs_supports: false,
    };
  }

  const overhangPct = round2((overhangArea / totalArea) * 100);
  const extremePct = round2((extremeArea / totalArea) * 100);

  return {
    threshold_deg: thresholdDeg,
    overhang_area_percent: overhangPct,
    extreme_overhang_area_percent: extremePct,
    needs_supports: overhangPct >= 5 || extremePct >= 2,
  };
}

export function encodeBinaryStl(mesh: ParsedMesh): Buffer {
  const triCount = mesh.triangleCount;
  const v = mesh.vertices;
  const out = Buffer.alloc(84 + 50 * triCount);
  out.write("PrintFlow PostProcessed STL (mm)", 0, "ascii");
  out.writeUInt32LE(triCount, 80);

  for (let t = 0; t < triCount; t++) {
    const vb = t * 9;
    const ob = 84 + t * 50;

    const ax = v[vb];
    const ay = v[vb + 1];
    const az = v[vb + 2];
    const bx = v[vb + 3];
    const by = v[vb + 4];
    const bz = v[vb + 5];
    const cx = v[vb + 6];
    const cy = v[vb + 7];
    const cz = v[vb + 8];

    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nLen = Math.hypot(nx, ny, nz);
    if (nLen > 1e-12) {
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
    }

    out.writeFloatLE(nx, ob);
    out.writeFloatLE(ny, ob + 4);
    out.writeFloatLE(nz, ob + 8);
    out.writeFloatLE(ax, ob + 12);
    out.writeFloatLE(ay, ob + 16);
    out.writeFloatLE(az, ob + 20);
    out.writeFloatLE(bx, ob + 24);
    out.writeFloatLE(by, ob + 28);
    out.writeFloatLE(bz, ob + 32);
    out.writeFloatLE(cx, ob + 36);
    out.writeFloatLE(cy, ob + 40);
    out.writeFloatLE(cz, ob + 44);
  }

  return out;
}

export function scaleAndAlignStlMesh(
  mesh: ParsedMesh,
  target?: TargetDimensionsInput
): { mesh: ParsedMesh; stlBuffer: Buffer } {
  const v = mesh.vertices;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < v.length; i += 3) {
    if (v[i] < minX) minX = v[i];
    if (v[i + 1] < minY) minY = v[i + 1];
    if (v[i + 2] < minZ) minZ = v[i + 2];
    if (v[i] > maxX) maxX = v[i];
    if (v[i + 1] > maxY) maxY = v[i + 1];
    if (v[i + 2] > maxZ) maxZ = v[i + 2];
  }

  const sx = maxX - minX;
  const sy = maxY - minY;
  const sz = maxZ - minZ;

  let fx = 1;
  let fy = 1;
  let fz = 1;

  if (target) {
    const ratios: Array<{ axis: 0 | 1 | 2; ratio: number }> = [];
    if (target.width_mm && target.width_mm > 0 && sx > 1e-8) {
      ratios.push({ axis: 0, ratio: target.width_mm / sx });
    }
    if (target.depth_mm && target.depth_mm > 0 && sy > 1e-8) {
      ratios.push({ axis: 1, ratio: target.depth_mm / sy });
    }
    if (target.height_mm && target.height_mm > 0 && sz > 1e-8) {
      ratios.push({ axis: 2, ratio: target.height_mm / sz });
    }

    const proportional = target.proportional ?? true;
    if (ratios.length === 1) {
      fx = fy = fz = ratios[0].ratio;
    } else if (ratios.length > 1) {
      if (proportional) {
        const s = Math.min(...ratios.map((r) => r.ratio));
        fx = fy = fz = s;
      } else {
        const avg = ratios.reduce((acc, r) => acc + r.ratio, 0) / ratios.length;
        fx = fy = fz = avg;
        for (const r of ratios) {
          if (r.axis === 0) fx = r.ratio;
          if (r.axis === 1) fy = r.ratio;
          if (r.axis === 2) fz = r.ratio;
        }
      }
    }
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const nextVerts = new Float64Array(v.length);
  for (let i = 0; i < v.length; i += 3) {
    nextVerts[i] = (v[i] - cx) * fx;
    nextVerts[i + 1] = (v[i + 1] - cy) * fy;
    nextVerts[i + 2] = (v[i + 2] - minZ) * fz;
  }

  const nextMesh: ParsedMesh = {
    format: "stl_binary",
    vertices: nextVerts,
    triangleCount: mesh.triangleCount,
  };
  return { mesh: nextMesh, stlBuffer: encodeBinaryStl(nextMesh) };
}

export function evaluatePrintability(params: {
  mesh: ParsedMesh;
  buildPlateMm?: BoundingBoxMm;
  maxTriangles?: number;
  overhangAngleDeg?: number;
}): PrintabilityReport {
  const buildPlate = params.buildPlateMm ?? getBuildPlateMm();
  const maxTriangles = params.maxTriangles ?? getMaxTriangles();
  const overhangDeg = params.overhangAngleDeg ?? DEFAULT_OVERHANG_ANGLE_DEG;

  const bbox = computeBoundingBoxMm(params.mesh);
  const volumeCm3 = computeVolumeCm3(params.mesh);
  const topo = analyzeMeshTopology(params.mesh);
  const overhang = analyzeOverhangs(params.mesh, overhangDeg);

  const exceedsBuildPlate =
    bbox.x > buildPlate.x || bbox.y > buildPlate.y || bbox.z > buildPlate.z;

  const warnings: string[] = [];
  const recommendedActions: string[] = [];

  if (!topo.is_watertight || topo.non_manifold_edges > 0) {
    warnings.push(
      `Mesh belum watertight/manifold (boundary=${topo.boundary_edges}, non_manifold=${topo.non_manifold_edges}).`
    );
    recommendedActions.push(
      "Jalankan auto-repair dengan Python trimesh atau voxel remeshing/thickening sebelum slicing."
    );
  }
  if (params.mesh.triangleCount > maxTriangles) {
    warnings.push(
      `Jumlah segitiga sangat tinggi (${params.mesh.triangleCount.toLocaleString("id-ID")} > ${maxTriangles.toLocaleString("id-ID")}).`
    );
    recommendedActions.push(
      "Lakukan quadric decimation untuk mencegah slicer lambat atau freeze."
    );
  }
  if (exceedsBuildPlate) {
    warnings.push(
      `Ukuran model (${bbox.x}×${bbox.y}×${bbox.z} mm) melebihi kapasitas build plate (${buildPlate.x}×${buildPlate.y}×${buildPlate.z} mm).`
    );
    recommendedActions.push(
      `Perkecil skala model agar muat di ${buildPlate.x}×${buildPlate.y}×${buildPlate.z} mm atau potong menjadi beberapa bagian.`
    );
  }
  if (overhang.needs_supports) {
    warnings.push(
      `Terdeteksi area overhang miring >${overhang.threshold_deg}° sebesar ${overhang.overhang_area_percent}% (ekstrem >60°: ${overhang.extreme_overhang_area_percent}%).`
    );
    recommendedActions.push(
      "Aktifkan struktur support (tree/organic support disarankan) atau putar orientasi cetak."
    );
  }
  if (volumeCm3 <= 0) {
    warnings.push(
      "Volume model terhitung 0 cm³; model mungkin tidak solid atau terlalu tipis."
    );
    recommendedActions.push(
      "Periksa ketebalan dinding model atau buat ulang dengan geometri solid."
    );
  }

  const repair: MeshRepairMetrics = {
    initial_is_watertight: topo.is_watertight,
    final_is_watertight: topo.is_watertight,
    is_winding_consistent: topo.is_winding_consistent,
    boundary_edges: topo.boundary_edges,
    non_manifold_edges: topo.non_manifold_edges,
    non_manifold_vertices: topo.non_manifold_vertices,
    auto_repaired: false,
    repair_actions: [],
    needs_remesh_or_thickening:
      !topo.is_watertight || topo.non_manifold_edges > 0,
  };

  const decimation: MeshDecimationMetrics = {
    decimated: false,
    method: null,
    triangles_before: params.mesh.triangleCount,
    triangles_after: params.mesh.triangleCount,
    max_triangles_cap: maxTriangles,
  };

  const isPrintable =
    (topo.is_watertight ||
      (topo.boundary_edges === 0 && topo.non_manifold_edges === 0)) &&
    !exceedsBuildPlate &&
    volumeCm3 > 0;

  return {
    is_printable: isPrintable,
    processor: "ts_fallback",
    warnings,
    recommended_actions: recommendedActions,
    bounding_box_mm: bbox,
    build_plate_mm: buildPlate,
    exceeds_build_plate: exceedsBuildPlate,
    triangle_count: params.mesh.triangleCount,
    volume_cm3: volumeCm3,
    repair,
    decimation,
    overhang,
  };
}
