import { describe, expect, it } from "vitest";
import { UnsupportedFormatError } from "@/lib/errors";
import { convertGlbToStl } from "@/lib/geometry/glb-to-stl";
import { computeVolumeCm3, isWatertight } from "@/lib/geometry/mesh-metrics";
import { parseStl } from "@/lib/geometry/stl-parser";

function buildCubeGlbBuffer(sideMeters = 1): Buffer {
  // 8 vertices of a unit cube centered at origin
  const h = sideMeters / 2;
  const positions = new Float32Array([
    -h, -h, -h,
     h, -h, -h,
     h,  h, -h,
    -h,  h, -h,
    -h, -h,  h,
     h, -h,  h,
     h,  h,  h,
    -h,  h,  h,
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2, // back (-Z)
    4, 5, 6, 4, 6, 7, // front (+Z)
    0, 1, 5, 0, 5, 4, // bottom (-Y)
    2, 3, 7, 2, 7, 6, // top (+Y)
    0, 4, 7, 0, 7, 3, // left (-X)
    1, 2, 6, 1, 6, 5, // right (+X)
  ]);

  const posBytes = Buffer.from(positions.buffer);
  const idxBytes = Buffer.from(indices.buffer);
  const binRaw = Buffer.concat([posBytes, idxBytes]);
  const binPad = (4 - (binRaw.byteLength % 4)) % 4;
  const binChunk = Buffer.concat([binRaw, Buffer.alloc(binPad)]);

  const gltf = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0 },
            indices: 1,
          },
        ],
      },
    ],
    buffers: [{ byteLength: binChunk.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.byteLength },
      { buffer: 0, byteOffset: posBytes.byteLength, byteLength: idxBytes.byteLength },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 8,
        type: "VEC3",
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: 36,
        type: "SCALAR",
      },
    ],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), "utf8");
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.from(" ".repeat(jsonPad), "utf8")]);

  const totalLength = 12 + 8 + jsonChunk.byteLength + 8 + binChunk.byteLength;
  const glb = Buffer.alloc(totalLength);

  glb.writeUInt32LE(0x46546c67, 0); // "glTF"
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLength, 8);

  let offset = 12;
  glb.writeUInt32LE(jsonChunk.byteLength, offset);
  glb.writeUInt32LE(0x4e4f534a, offset + 4);
  jsonChunk.copy(glb, offset + 8);
  offset += 8 + jsonChunk.byteLength;

  glb.writeUInt32LE(binChunk.byteLength, offset);
  glb.writeUInt32LE(0x004e4942, offset + 4);
  binChunk.copy(glb, offset + 8);

  return glb;
}

describe("convertGlbToStl", () => {
  it("converts a unit GLB cube into a scaled 15mm watertight binary STL", () => {
    const glb = buildCubeGlbBuffer(1);
    const result = convertGlbToStl(glb, 15);

    expect(result.geometryMetadata.triangle_count).toBe(12);
    expect(result.geometryMetadata.bounding_box_mm).toEqual({
      x: 15,
      y: 15,
      z: 15,
    });
    expect(result.geometryMetadata.volume_cm3).toBeCloseTo(3.375, 3);
    expect(result.geometryMetadata.is_watertight).toBe(true);

    const parsed = parseStl(Uint8Array.from(result.stlBuffer).buffer);
    expect(computeVolumeCm3(parsed)).toBeCloseTo(3.375, 3);
    expect(isWatertight(parsed)).toBe(true);
  });

  it("throws UnsupportedFormatError for invalid GLB buffer", () => {
    expect(() => convertGlbToStl(Buffer.from("not-a-glb"), 80)).toThrow(
      UnsupportedFormatError
    );
  });
});
