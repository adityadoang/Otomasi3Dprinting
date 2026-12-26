import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { UnsupportedFormatError } from "@/lib/errors";
import { parseObj } from "@/lib/geometry/obj-parser";
import { parseStl } from "@/lib/geometry/stl-parser";
import {
  computeBoundingBoxMm,
  computeVolumeCm3,
  isWatertight,
} from "@/lib/geometry/mesh-metrics";

function buildCubeTriangles(size: number): [number, number, number][][] {
  const v: [number, number, number][] = [
    [0, 0, 0],
    [size, 0, 0],
    [size, size, 0],
    [0, size, 0],
    [0, 0, size],
    [size, 0, size],
    [size, size, size],
    [0, size, size],
  ];
  const faces: [number, number, number][] = [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [2, 3, 7],
    [2, 7, 6],
    [0, 4, 7],
    [0, 7, 3],
    [1, 2, 6],
    [1, 6, 5],
  ];
  return faces.map(([a, b, c]) => [v[a], v[b], v[c]]);
}

function makeAsciiCubeStl(size: number): ArrayBuffer {
  const tris = buildCubeTriangles(size);
  let stl = "solid cube\n";
  for (const [a, b, c] of tris) {
    stl += "  facet normal 0 0 0\n    outer loop\n";
    stl += `      vertex ${a[0]} ${a[1]} ${a[2]}\n`;
    stl += `      vertex ${b[0]} ${b[1]} ${b[2]}\n`;
    stl += `      vertex ${c[0]} ${c[1]} ${c[2]}\n`;
    stl += "    endloop\n  endfacet\n";
  }
  stl += "endsolid cube\n";
  return new TextEncoder().encode(stl).buffer;
}

function makeBinaryCubeStl(size: number, headerText = "binary cube"): ArrayBuffer {
  const tris = buildCubeTriangles(size);
  const buffer = new ArrayBuffer(84 + 50 * tris.length);
  const bytes = new Uint8Array(buffer);
  const headerBytes = new TextEncoder().encode(headerText);
  bytes.set(headerBytes.slice(0, 80), 0);

  const view = new DataView(buffer);
  view.setUint32(80, tris.length, true);

  tris.forEach(([a, b, c], idx) => {
    const offset = 84 + idx * 50;
    const coords = [...a, ...b, ...c];
    coords.forEach((val, j) => {
      view.setFloat32(offset + 12 + j * 4, val, true);
    });
  });

  return buffer;
}

describe("3D geometry parsers and mesh metrics", () => {
  it("parses 10mm ASCII STL cube with volume 1.000 cm3, 10x10x10 bbox, watertight true", () => {
    const mesh = parseStl(makeAsciiCubeStl(10));
    expect(mesh.format).toBe("stl_ascii");
    expect(mesh.triangleCount).toBe(12);
    expect(computeVolumeCm3(mesh)).toBeCloseTo(1.0, 3);
    expect(computeBoundingBoxMm(mesh)).toEqual({ x: 10, y: 10, z: 10 });
    expect(isWatertight(mesh)).toBe(true);
  });

  it("parses 10mm binary STL cube with identical volume and watertight true", () => {
    const mesh = parseStl(makeBinaryCubeStl(10));
    expect(mesh.format).toBe("stl_binary");
    expect(mesh.triangleCount).toBe(12);
    expect(computeVolumeCm3(mesh)).toBeCloseTo(1.0, 3);
    expect(computeBoundingBoxMm(mesh)).toEqual({ x: 10, y: 10, z: 10 });
    expect(isWatertight(mesh)).toBe(true);
  });

  it("detects binary STL even when header begins with 'solid'", () => {
    const mesh = parseStl(makeBinaryCubeStl(10, "solid binary_cube_header"));
    expect(mesh.format).toBe("stl_binary");
    expect(computeVolumeCm3(mesh)).toBeCloseTo(1.0, 3);
  });

  it("throws UnsupportedFormatError on random invalid buffer", () => {
    const invalid = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).buffer;
    expect(() => parseStl(invalid)).toThrow(UnsupportedFormatError);
  });

  it("parses OBJ cube with quads and negative indices", () => {
    const obj = [
      "v 0 0 0",
      "v 10 0 0",
      "v 10 10 0",
      "v 0 10 0",
      "v 0 0 10",
      "v 10 0 10",
      "v 10 10 10",
      "v 0 10 10",
      "f 1/1 4/1 3/1 2/1",
      "f 5//1 6//1 7//1 8//1",
      "f 1 2 6 5",
      "f 3 4 8 7",
      "f -8 -4 -1 -5",
      "f 2 3 7 6",
    ].join("\n");

    const mesh = parseObj(obj);
    expect(mesh.format).toBe("obj");
    expect(mesh.triangleCount).toBe(12);
    expect(computeVolumeCm3(mesh)).toBeCloseTo(1.0, 3);
    expect(computeBoundingBoxMm(mesh)).toEqual({ x: 10, y: 10, z: 10 });
    expect(isWatertight(mesh)).toBe(true);
  });

  it("parses seed figur_naga_kecil.stl with reasonable positive volume", () => {
    const filePath = path.resolve(
      process.cwd(),
      "public/seed/models/figur_naga_kecil.stl"
    );
    const bytes = fs.readFileSync(filePath);
    const arrayBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    );
    const mesh = parseStl(arrayBuffer);
    expect(mesh.format).toBe("stl_binary");
    expect(computeVolumeCm3(mesh)).toBeGreaterThan(10);
    expect(isWatertight(mesh)).toBe(true);
  });

  it("has zero @prisma/client imports in lib/geometry/", () => {
    const dir = path.resolve(process.cwd(), "lib/geometry");
    for (const file of fs.readdirSync(dir)) {
      const content = fs.readFileSync(path.join(dir, file), "utf8");
      expect(content).not.toMatch(/@prisma\/client/);
    }
  });
});

describe("Batas segitiga OBJ", () => {
  it("menolak satu face berisi jutaan titik sebelum menghitungnya", () => {
    const obj = `v 0 0 0\nv 10 0 0\nv 0 10 0\nf ${"1 2 3 ".repeat(400_000)}`;
    expect(() => parseObj(obj)).toThrow(/terlalu rumit/);
  });
});

describe("STL yang sengaja diperberat", () => {
  it("menolak deretan angka sangat panjang dengan cepat", () => {
    const text = `solid x\nvertex ${"1".repeat(1_000_000)}\n`;
    const started = Date.now();
    expect(() => parseStl(new TextEncoder().encode(text).buffer)).toThrow();
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("isWatertight", () => {
  const corners = [
    [0, 0, 0],
    [10, 0, 0],
    [0, 10, 0],
    [0, 0, 10],
  ];
  const mesh = (faces: number[][]) => ({
    format: "obj" as const,
    triangleCount: faces.length,
    vertices: Float64Array.from(faces.flat().flatMap((i) => corners[i])),
  });
  const closed = [
    [0, 2, 1],
    [0, 1, 3],
    [1, 2, 3],
    [2, 0, 3],
  ];

  it("menerima mesh tertutup, juga bila nol ditulis sebagai -0", () => {
    const solid = mesh(closed);
    expect(isWatertight(solid)).toBe(true);
    solid.vertices[0] = -0;
    expect(isWatertight(solid)).toBe(true);
  });

  it("menolak lubang, arah terbalik, sisi ganda, dan segitiga gepeng", () => {
    expect(isWatertight(mesh([...closed.slice(0, 3), [2, 3, 0]]))).toBe(false);
    expect(isWatertight(mesh([...closed, closed[0]]))).toBe(false);
    expect(isWatertight(mesh([...closed, ...closed]))).toBe(false);
    expect(isWatertight(mesh([...closed.slice(0, 3), [2, 2, 3]]))).toBe(false);
  });

  it("memeriksa 400 ribu segitiga acak dalam waktu singkat", () => {
    const vertices = Float64Array.from({ length: 400_000 * 9 }, () =>
      Math.random()
    );
    const started = Date.now();
    isWatertight({ format: "stl_binary", triangleCount: 400_000, vertices });
    expect(Date.now() - started).toBeLessThan(1500);
  });
});
