import { UnsupportedFormatError } from "@/lib/errors";
import {
  computeBoundingBoxMm,
  computeVolumeCm3,
  isWatertight,
} from "./mesh-metrics";
import { computeSilhouette } from "./silhouette";
import type { GeometryMetadata, ParsedMesh } from "./types";

type GltfJson = {
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: Array<{
    mesh?: number;
    children?: number[];
    matrix?: number[];
    translation?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
  }>;
  meshes?: Array<{
    primitives?: Array<{
      attributes?: Record<string, number>;
      indices?: number;
      mode?: number;
    }>;
  }>;
  accessors?: Array<{
    bufferView?: number;
    byteOffset?: number;
    componentType: number;
    count: number;
    type: string;
  }>;
  bufferViews?: Array<{
    buffer: number;
    byteOffset?: number;
    byteLength: number;
    byteStride?: number;
  }>;
};

type Mat4 = [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
];

const IDENTITY_MAT4: Mat4 = [
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
];

function multiplyMat4(a: Mat4, b: Mat4): Mat4 {
  const out: number[] = new Array(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out as Mat4;
}

function composeTrs(
  t: [number, number, number] = [0, 0, 0],
  q: [number, number, number, number] = [0, 0, 0, 1],
  s: [number, number, number] = [1, 1, 1]
): Mat4 {
  const [x, y, z, w] = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;

  return [
    (1 - (yy + zz)) * s[0],
    (xy + wz) * s[0],
    (xz - wy) * s[0],
    0,
    (xy - wz) * s[1],
    (1 - (xx + zz)) * s[1],
    (yz + wx) * s[1],
    0,
    (xz + wy) * s[2],
    (yz - wx) * s[2],
    (1 - (xx + yy)) * s[2],
    0,
    t[0],
    t[1],
    t[2],
    1,
  ];
}

function transformPoint(m: Mat4, x: number, y: number, z: number): [number, number, number] {
  const tx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const ty = m[1] * x + m[5] * y + m[9] * z + m[13];
  const tz = m[2] * x + m[6] * y + m[10] * z + m[14];
  return [tx, ty, tz];
}

function parseGlbChunks(glbBuffer: Buffer): { json: GltfJson; bin: Buffer } {
  if (glbBuffer.byteLength < 20) {
    throw new UnsupportedFormatError("File GLB terlalu kecil atau rusak.");
  }

  const magic = glbBuffer.readUInt32LE(0);
  const version = glbBuffer.readUInt32LE(4);
  if (magic !== 0x46546c67 || version !== 2) {
    throw new UnsupportedFormatError("Header file GLB 2.0 tidak valid.");
  }

  let offset = 12;
  let json: GltfJson | null = null;
  let bin: Buffer = Buffer.alloc(0);

  while (offset + 8 <= glbBuffer.byteLength) {
    const chunkLen = glbBuffer.readUInt32LE(offset);
    const chunkType = glbBuffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkLen;
    if (dataEnd > glbBuffer.byteLength) {
      break;
    }

    if (chunkType === 0x4e4f534a) {
      const rawJson = glbBuffer.subarray(dataStart, dataEnd).toString("utf8");
      json = JSON.parse(rawJson) as GltfJson;
    } else if (chunkType === 0x004e4942) {
      bin = glbBuffer.subarray(dataStart, dataEnd);
    }

    offset = dataEnd;
  }

  if (!json || !json.meshes || !json.accessors || !json.bufferViews) {
    throw new UnsupportedFormatError(
      "File GLB tidak memiliki data mesh glTF yang lengkap."
    );
  }

  return { json, bin };
}

function readPositions(
  json: GltfJson,
  bin: Buffer,
  accessorIndex: number
): Float32Array {
  const accessor = json.accessors?.[accessorIndex];
  if (!accessor || accessor.bufferView === undefined || accessor.componentType !== 5126) {
    throw new UnsupportedFormatError("Accessor POSITION GLB tidak didukung.");
  }
  const view = json.bufferViews?.[accessor.bufferView];
  if (!view) {
    throw new UnsupportedFormatError("BufferView POSITION GLB tidak ditemukan.");
  }

  const baseOffset = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride && view.byteStride >= 12 ? view.byteStride : 12;
  const out = new Float32Array(accessor.count * 3);

  for (let i = 0; i < accessor.count; i++) {
    const pos = baseOffset + i * stride;
    if (pos + 12 > bin.byteLength) {
      throw new UnsupportedFormatError("Data vertex GLB terpotong.");
    }
    out[i * 3] = bin.readFloatLE(pos);
    out[i * 3 + 1] = bin.readFloatLE(pos + 4);
    out[i * 3 + 2] = bin.readFloatLE(pos + 8);
  }
  return out;
}

function readIndices(
  json: GltfJson,
  bin: Buffer,
  accessorIndex: number
): Uint32Array {
  const accessor = json.accessors?.[accessorIndex];
  if (!accessor || accessor.bufferView === undefined) {
    throw new UnsupportedFormatError("Accessor indices GLB tidak valid.");
  }
  const view = json.bufferViews?.[accessor.bufferView];
  if (!view) {
    throw new UnsupportedFormatError("BufferView indices GLB tidak ditemukan.");
  }

  const baseOffset = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const componentSize =
    accessor.componentType === 5121
      ? 1
      : accessor.componentType === 5123
        ? 2
        : accessor.componentType === 5125
          ? 4
          : 0;

  if (componentSize === 0) {
    throw new UnsupportedFormatError("Tipe indeks GLB tidak didukung.");
  }

  const stride =
    view.byteStride && view.byteStride >= componentSize
      ? view.byteStride
      : componentSize;
  const out = new Uint32Array(accessor.count);

  for (let i = 0; i < accessor.count; i++) {
    const pos = baseOffset + i * stride;
    if (pos + componentSize > bin.byteLength) {
      throw new UnsupportedFormatError("Data indeks GLB terpotong.");
    }
    if (componentSize === 1) {
      out[i] = bin.readUInt8(pos);
    } else if (componentSize === 2) {
      out[i] = bin.readUInt16LE(pos);
    } else {
      out[i] = bin.readUInt32LE(pos);
    }
  }
  return out;
}

export function convertGlbToStl(
  glbBuffer: Buffer,
  targetHeightMm = 80
): {
  stlBuffer: Buffer;
  geometryMetadata: GeometryMetadata;
} {
  const { json, bin } = parseGlbChunks(glbBuffer);
  const rawTriangleCoords: number[] = [];

  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];

  const appendMesh = (meshIndex: number, worldMatrix: Mat4) => {
    const mesh = meshes[meshIndex];
    if (!mesh?.primitives) return;

    for (const prim of mesh.primitives) {
      if (prim.mode !== undefined && prim.mode !== 4) {
        continue;
      }
      const posAccessorIndex = prim.attributes?.POSITION;
      if (posAccessorIndex === undefined) {
        continue;
      }

      const positions = readPositions(json, bin, posAccessorIndex);
      const vertexCount = positions.length / 3;
      const indices =
        prim.indices !== undefined
          ? readIndices(json, bin, prim.indices)
          : Uint32Array.from({ length: vertexCount }, (_, idx) => idx);

      const triCount = Math.floor(indices.length / 3);
      for (let t = 0; t < triCount; t++) {
        for (let corner = 0; corner < 3; corner++) {
          const vi = indices[t * 3 + corner];
          const [gx, gy, gz] = transformPoint(
            worldMatrix,
            positions[vi * 3],
            positions[vi * 3 + 1],
            positions[vi * 3 + 2]
          );
          // Convert glTF Y-up to 3D-print Z-up: (x, -z, y)
          rawTriangleCoords.push(gx, -gz, gy);
        }
      }
    }
  };

  const visitNode = (nodeIndex: number, parentMatrix: Mat4) => {
    const node = nodes[nodeIndex];
    if (!node) return;
    const localMatrix: Mat4 =
      node.matrix && node.matrix.length === 16
        ? (node.matrix as Mat4)
        : composeTrs(node.translation, node.rotation, node.scale);
    const worldMatrix = multiplyMat4(parentMatrix, localMatrix);

    if (node.mesh !== undefined) {
      appendMesh(node.mesh, worldMatrix);
    }
    if (node.children) {
      for (const childIdx of node.children) {
        visitNode(childIdx, worldMatrix);
      }
    }
  };

  const activeScene = json.scenes?.[json.scene ?? 0];
  if (activeScene?.nodes && activeScene.nodes.length > 0) {
    for (const rootIdx of activeScene.nodes) {
      visitNode(rootIdx, IDENTITY_MAT4);
    }
  } else if (nodes.length > 0) {
    const childSet = new Set<number>();
    for (const n of nodes) {
      for (const c of n.children ?? []) {
        childSet.add(c);
      }
    }
    for (let i = 0; i < nodes.length; i++) {
      if (!childSet.has(i)) {
        visitNode(i, IDENTITY_MAT4);
      }
    }
  } else {
    for (let m = 0; m < meshes.length; m++) {
      appendMesh(m, IDENTITY_MAT4);
    }
  }

  if (rawTriangleCoords.length < 9) {
    throw new UnsupportedFormatError(
      "File GLB tidak mengandung segitiga geometri yang valid."
    );
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < rawTriangleCoords.length; i += 3) {
    const x = rawTriangleCoords[i];
    const y = rawTriangleCoords[i + 1];
    const z = rawTriangleCoords[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const spanZ = maxZ - minZ;
  const maxSpan = Math.max(spanX, spanY, spanZ);
  const referenceSpan = spanZ > 1e-5 ? spanZ : maxSpan;

  if (referenceSpan <= 1e-8) {
    throw new UnsupportedFormatError("Model GLB memiliki dimensi nol.");
  }

  const clampedHeight = Math.min(250, Math.max(15, targetHeightMm));
  const scale = clampedHeight / referenceSpan;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const scaledVertices = new Float64Array(rawTriangleCoords.length);
  for (let i = 0; i < rawTriangleCoords.length; i += 3) {
    scaledVertices[i] = (rawTriangleCoords[i] - centerX) * scale;
    scaledVertices[i + 1] = (rawTriangleCoords[i + 1] - centerY) * scale;
    scaledVertices[i + 2] = (rawTriangleCoords[i + 2] - minZ) * scale;
  }

  const triangleCount = scaledVertices.length / 9;
  const stlBuffer = Buffer.alloc(84 + 50 * triangleCount);
  stlBuffer.write("PrintFlow GLB->STL (mm)", 0, "ascii");
  stlBuffer.writeUInt32LE(triangleCount, 80);

  for (let t = 0; t < triangleCount; t++) {
    const vBase = t * 9;
    const outBase = 84 + t * 50;

    const ax = scaledVertices[vBase];
    const ay = scaledVertices[vBase + 1];
    const az = scaledVertices[vBase + 2];
    const bx = scaledVertices[vBase + 3];
    const by = scaledVertices[vBase + 4];
    const bz = scaledVertices[vBase + 5];
    const cx = scaledVertices[vBase + 6];
    const cy = scaledVertices[vBase + 7];
    const cz = scaledVertices[vBase + 8];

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

    stlBuffer.writeFloatLE(nx, outBase);
    stlBuffer.writeFloatLE(ny, outBase + 4);
    stlBuffer.writeFloatLE(nz, outBase + 8);
    stlBuffer.writeFloatLE(ax, outBase + 12);
    stlBuffer.writeFloatLE(ay, outBase + 16);
    stlBuffer.writeFloatLE(az, outBase + 20);
    stlBuffer.writeFloatLE(bx, outBase + 24);
    stlBuffer.writeFloatLE(by, outBase + 28);
    stlBuffer.writeFloatLE(bz, outBase + 32);
    stlBuffer.writeFloatLE(cx, outBase + 36);
    stlBuffer.writeFloatLE(cy, outBase + 40);
    stlBuffer.writeFloatLE(cz, outBase + 44);
  }

  const parsedMesh: ParsedMesh = {
    format: "stl_binary",
    vertices: scaledVertices,
    triangleCount,
  };

  const volumeCm3 = computeVolumeCm3(parsedMesh);
  const boundingBoxMm = computeBoundingBoxMm(parsedMesh);
  const watertight = isWatertight(parsedMesh);

  return {
    stlBuffer,
    geometryMetadata: {
      format: "stl_binary",
      triangle_count: triangleCount,
      bounding_box_mm: boundingBoxMm,
      volume_cm3: volumeCm3,
      is_watertight: watertight,
      warnings: watertight
        ? []
        : ["Mesh hasil rekonstruksi neural memiliki celah minor (non-watertight); estimasi volume menggunakan tanda medium."],
      silhouette: computeSilhouette(parsedMesh),
    },
  };
}
