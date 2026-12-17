import { describe, expect, it } from "vitest";
import { computeSilhouette } from "@/lib/geometry/silhouette";
import type { ParsedMesh } from "@/lib/geometry/types";

type Point = [number, number, number];

function pyramid(base: number, top: number, height: number): ParsedMesh {
  const ring = (half: number, z: number): Point[] => [
    [-half, -half, z],
    [half, -half, z],
    [half, half, z],
    [-half, half, z],
  ];
  const low = ring(base / 2, 0);
  const high = ring(top / 2, height);
  const triangles: Point[] = [];
  for (let i = 0; i < 4; i += 1) {
    const next = (i + 1) % 4;
    triangles.push(low[i], low[next], high[next], low[i], high[next], high[i]);
  }
  return {
    format: "stl_binary",
    vertices: Float64Array.from(triangles.flat()),
    triangleCount: triangles.length / 3,
  };
}

describe("computeSilhouette", () => {
  it("kotak punya lebar yang sama di semua lapisan", () => {
    const widths = computeSilhouette(pyramid(20, 20, 30));
    expect(widths.length).toBeGreaterThan(10);
    expect(new Set(widths)).toEqual(new Set([1]));
  });

  it("model yang mengecil ke atas makin sempit dari bawah ke atas", () => {
    const widths = computeSilhouette(pyramid(40, 10, 50));
    expect(widths[0]).toBe(1);
    expect(widths.at(-1)).toBeCloseTo(0.27, 1);
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
  });

  it("mesh datar tidak punya siluet", () => {
    expect(computeSilhouette(pyramid(20, 10, 0))).toEqual([]);
  });
});
