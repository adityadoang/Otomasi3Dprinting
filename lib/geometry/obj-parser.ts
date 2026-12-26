import { UnsupportedFormatError } from "@/lib/errors";
import type { ParsedMesh } from "./types";

// File 20 MB yang wajar berisi sekitar 400 ribu segitiga. Tanpa batas ini satu
// face dengan jutaan titik bisa membekukan server.
const MAX_TRIANGLES = 1_000_000;

function parseFaceVertexIndex(token: string, vertexCount: number): number {
  const indexPart = token.split("/")[0];
  if (!indexPart) {
    throw new UnsupportedFormatError("Indeks vertex pada face OBJ kosong.");
  }
  const rawIndex = Number.parseInt(indexPart, 10);
  if (!Number.isInteger(rawIndex) || rawIndex === 0) {
    throw new UnsupportedFormatError(
      `Indeks face OBJ tidak valid: "${token}".`
    );
  }

  const zeroBased = rawIndex > 0 ? rawIndex - 1 : vertexCount + rawIndex;
  if (zeroBased < 0 || zeroBased >= vertexCount) {
    throw new UnsupportedFormatError(
      `Indeks face OBJ di luar jangkauan: "${token}".`
    );
  }
  return zeroBased;
}

export function parseObj(text: string): ParsedMesh {
  const vertexPositions: number[] = [];
  const triangleCoords: number[] = [];

  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    if (line.startsWith("v ") || line.startsWith("v\t")) {
      const parts = line.split(/\s+/);
      if (parts.length < 4) {
        throw new UnsupportedFormatError("Baris vertex OBJ tidak lengkap.");
      }
      const x = Number(parts[1]);
      const y = Number(parts[2]);
      const z = Number(parts[3]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        throw new UnsupportedFormatError("Koordinat vertex OBJ tidak valid.");
      }
      vertexPositions.push(x, y, z);
    } else if (line.startsWith("f ") || line.startsWith("f\t")) {
      const parts = line.split(/\s+/).slice(1);
      if (parts.length < 3) {
        throw new UnsupportedFormatError(
          "Face OBJ harus memiliki minimal 3 vertex."
        );
      }

      if (triangleCoords.length / 9 + parts.length - 2 > MAX_TRIANGLES) {
        throw new UnsupportedFormatError(
          "Model OBJ terlalu rumit. Kurangi jumlah segitiganya sampai di bawah 1 juta."
        );
      }

      const vertexCount = vertexPositions.length / 3;
      const indices = parts.map((token) =>
        parseFaceVertexIndex(token, vertexCount)
      );

      const v0 = indices[0];
      for (let i = 1; i < indices.length - 1; i++) {
        const v1 = indices[i];
        const v2 = indices[i + 1];
        triangleCoords.push(
          vertexPositions[v0 * 3],
          vertexPositions[v0 * 3 + 1],
          vertexPositions[v0 * 3 + 2],
          vertexPositions[v1 * 3],
          vertexPositions[v1 * 3 + 1],
          vertexPositions[v1 * 3 + 2],
          vertexPositions[v2 * 3],
          vertexPositions[v2 * 3 + 1],
          vertexPositions[v2 * 3 + 2]
        );
      }
    }
  }

  if (triangleCoords.length === 0) {
    throw new UnsupportedFormatError(
      "File OBJ tidak memiliki face segitiga yang valid."
    );
  }

  return {
    format: "obj",
    vertices: Float64Array.from(triangleCoords),
    triangleCount: triangleCoords.length / 9,
  };
}
