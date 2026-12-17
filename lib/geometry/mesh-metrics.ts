import type { BoundingBoxMm, ParsedMesh } from "./types";

function roundTo3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function computeVolumeCm3(mesh: ParsedMesh): number {
  const v = mesh.vertices;
  let signedVolumeMm3 = 0;

  for (let i = 0; i < mesh.triangleCount; i++) {
    const base = i * 9;
    const x1 = v[base];
    const y1 = v[base + 1];
    const z1 = v[base + 2];

    const x2 = v[base + 3];
    const y2 = v[base + 4];
    const z2 = v[base + 5];

    const x3 = v[base + 6];
    const y3 = v[base + 7];
    const z3 = v[base + 8];

    // Cross product v2 x v3
    const cx = y2 * z3 - z2 * y3;
    const cy = z2 * x3 - x2 * z3;
    const cz = x2 * y3 - y2 * x3;

    // Dot product v1 . (v2 x v3) / 6
    signedVolumeMm3 += (x1 * cx + y1 * cy + z1 * cz) / 6;
  }

  const volumeCm3 = Math.abs(signedVolumeMm3) / 1000;
  return roundTo3(volumeCm3);
}

export function computeBoundingBoxMm(mesh: ParsedMesh): BoundingBoxMm {
  const v = mesh.vertices;
  if (v.length === 0) {
    return { x: 0, y: 0, z: 0 };
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < v.length; i += 3) {
    const x = v[i];
    const y = v[i + 1];
    const z = v[i + 2];

    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  return {
    x: roundTo3(maxX - minX),
    y: roundTo3(maxY - minY),
    z: roundTo3(maxZ - minZ),
  };
}

function quantizeVertexKey(x: number, y: number, z: number): string {
  const qx = Math.round(x * 1e6);
  const qy = Math.round(y * 1e6);
  const qz = Math.round(z * 1e6);
  return `${qx},${qy},${qz}`;
}

export function isWatertight(mesh: ParsedMesh): boolean {
  if (mesh.triangleCount < 4) {
    return false;
  }

  const v = mesh.vertices;
  const vertexIds = new Map<string, number>();
  let nextVertexId = 0;

  function getVertexId(offset: number): number {
    const key = quantizeVertexKey(v[offset], v[offset + 1], v[offset + 2]);
    const existing = vertexIds.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const id = nextVertexId++;
    vertexIds.set(key, id);
    return id;
  }

  const directedEdgeCounts = new Map<string, number>();

  for (let i = 0; i < mesh.triangleCount; i++) {
    const base = i * 9;
    const a = getVertexId(base);
    const b = getVertexId(base + 3);
    const c = getVertexId(base + 6);

    if (a === b || b === c || c === a) {
      return false;
    }

    const edges: [number, number][] = [
      [a, b],
      [b, c],
      [c, a],
    ];

    for (const [u, w] of edges) {
      const key = `${u}->${w}`;
      directedEdgeCounts.set(key, (directedEdgeCounts.get(key) ?? 0) + 1);
    }
  }

  for (const [edgeKey, count] of directedEdgeCounts.entries()) {
    if (count !== 1) {
      return false;
    }
    const [u, w] = edgeKey.split("->");
    const reverseKey = `${w}->${u}`;
    if (directedEdgeCounts.get(reverseKey) !== 1) {
      return false;
    }
  }

  return true;
}
