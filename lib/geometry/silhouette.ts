import type { ParsedMesh } from "./types";

const SLICES = 36;

/**
 * Lebar model di tiap ketinggian, dari bawah ke atas, relatif terhadap bagian
 * terlebarnya. Dipakai untuk menggambar kemajuan cetak lapis demi lapis.
 */
export function computeSilhouette(mesh: ParsedMesh): number[] {
  const v = mesh.vertices;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i += 1) {
    const axis = i % 3;
    min[axis] = Math.min(min[axis], v[i]);
    max[axis] = Math.max(max[axis], v[i]);
  }
  const height = max[2] - min[2];
  const side = max[0] - min[0] >= max[1] - min[1] ? 0 : 1;
  if (!(height > 0)) {
    return [];
  }

  const low = new Array<number>(SLICES).fill(Infinity);
  const high = new Array<number>(SLICES).fill(-Infinity);
  const sliceHeight = (i: number) => min[2] + ((i + 0.5) / SLICES) * height;

  for (let base = 0; base < mesh.triangleCount * 9; base += 9) {
    for (let edge = 0; edge < 3; edge += 1) {
      const a = base + edge * 3;
      const b = base + ((edge + 1) % 3) * 3;
      const bottom = v[a + 2] <= v[b + 2] ? a : b;
      const top = bottom === a ? b : a;
      const rise = v[top + 2] - v[bottom + 2];
      if (rise <= 0) {
        continue;
      }
      const first = Math.max(
        0,
        Math.ceil(((v[bottom + 2] - min[2]) / height) * SLICES - 0.5)
      );
      for (let i = first; i < SLICES && sliceHeight(i) <= v[top + 2]; i += 1) {
        const share = (sliceHeight(i) - v[bottom + 2]) / rise;
        const at =
          v[bottom + side] + share * (v[top + side] - v[bottom + side]);
        low[i] = Math.min(low[i], at);
        high[i] = Math.max(high[i], at);
      }
    }
  }

  const widths = high.map((value, i) => Math.max(0, value - low[i]));
  const widest = Math.max(...widths);
  return widest > 0
    ? widths.map((width) => Math.round((width / widest) * 100) / 100)
    : [];
}
