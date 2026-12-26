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

// Acak per proses, supaya file tidak bisa dirancang agar semua titiknya
// menumpuk di satu tempat pada tabel.
const HASH_SEED = Math.floor(Math.random() * 0x7fffffff) | 1;

/** Memberi nomor yang sama untuk titik yang berimpit, dibulatkan ke 1e-6 mm. */
function weldVertices(v: Float64Array): Int32Array {
  const count = v.length / 3;
  let capacity = 16;
  while (capacity < count * 2) {
    capacity *= 2;
  }
  const table = new Int32Array(capacity).fill(-1);
  const ids = new Int32Array(count);
  const points = new Float64Array(v.length);
  const words = new Int32Array(points.buffer);

  for (let i = 0; i < count; i++) {
    for (let axis = 0; axis < 3; axis++) {
      // Ditambah 0 supaya -0 dan 0 dianggap sama.
      points[i * 3 + axis] = Math.round(v[i * 3 + axis] * 1e6) + 0;
    }
    let hash = HASH_SEED;
    for (let word = i * 6; word < i * 6 + 6; word++) {
      hash = Math.imul(hash ^ words[word], 0x5bd1e995);
      hash ^= hash >>> 15;
    }
    let slot = hash & (capacity - 1);
    while (table[slot] !== -1) {
      const other = table[slot] * 3;
      if (
        points[other] === points[i * 3] &&
        points[other + 1] === points[i * 3 + 1] &&
        points[other + 2] === points[i * 3 + 2]
      ) {
        break;
      }
      slot = (slot + 1) & (capacity - 1);
    }
    if (table[slot] === -1) {
      table[slot] = i;
    }
    ids[i] = table[slot];
  }
  return ids;
}

/** Rapat bila tiap sisi segitiga punya tepat satu pasangan berlawanan arah. */
export function isWatertight(mesh: ParsedMesh): boolean {
  if (mesh.triangleCount < 4) {
    return false;
  }
  const ids = weldVertices(mesh.vertices);
  const stride = ids.length;
  const forward = new Float64Array(stride);
  const backward = new Float64Array(stride);

  for (let i = 0; i < stride; i++) {
    const u = ids[i];
    const w = ids[i % 3 === 2 ? i - 2 : i + 1];
    if (u === w) {
      return false;
    }
    forward[i] = u * stride + w;
    backward[i] = w * stride + u;
  }

  forward.sort();
  backward.sort();
  for (let i = 0; i < stride; i++) {
    if (forward[i] !== backward[i] || forward[i] === forward[i - 1]) {
      return false;
    }
  }
  return true;
}
