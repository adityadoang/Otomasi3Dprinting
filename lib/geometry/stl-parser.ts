import { UnsupportedFormatError } from "@/lib/errors";
import type { ParsedMesh } from "./types";

const BINARY_HEADER_BYTES = 80;
const BINARY_TRIANGLE_BYTES = 50;
const BINARY_MIN_BYTES = 84;

function parseBinaryStl(buffer: ArrayBuffer, triangleCount: number): ParsedMesh {
  const view = new DataView(buffer);
  const vertices = new Float64Array(triangleCount * 9);

  for (let i = 0; i < triangleCount; i++) {
    const base = BINARY_MIN_BYTES + i * BINARY_TRIANGLE_BYTES;
    const out = i * 9;
    // Skip 12-byte facet normal (bytes 0..11), read 3 vertices (9 float32 values)
    for (let j = 0; j < 9; j++) {
      const value = view.getFloat32(base + 12 + j * 4, true);
      if (!Number.isFinite(value)) {
        throw new UnsupportedFormatError(
          "File binary STL mengandung nilai koordinat tidak valid."
        );
      }
      vertices[out + j] = value;
    }
  }

  return {
    format: "stl_binary",
    vertices,
    triangleCount,
  };
}

function parseAsciiStl(text: string): ParsedMesh {
  const trimmed = text.trimStart();
  if (!/^solid\b/i.test(trimmed)) {
    throw new UnsupportedFormatError("Header file STL ASCII tidak valid.");
  }

  // Pola angka yang rinci membuat deretan angka sangat panjang membekukan
  // server, jadi di sini cukup dipotong per kata lalu diperiksa Number().
  const vertexRegex = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;

  const coords: number[] = [];
  let match: RegExpExecArray | null = vertexRegex.exec(trimmed);
  while (match !== null) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    const z = Number(match[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new UnsupportedFormatError(
        "File ASCII STL mengandung vertex tidak valid."
      );
    }
    coords.push(x, y, z);
    match = vertexRegex.exec(trimmed);
  }

  if (coords.length === 0 || coords.length % 9 !== 0) {
    throw new UnsupportedFormatError(
      "File ASCII STL tidak memiliki segitiga lengkap yang valid."
    );
  }

  return {
    format: "stl_ascii",
    vertices: Float64Array.from(coords),
    triangleCount: coords.length / 9,
  };
}

export function parseStl(buffer: ArrayBuffer): ParsedMesh {
  if (buffer.byteLength >= BINARY_MIN_BYTES) {
    const view = new DataView(buffer);
    const triangleCount = view.getUint32(BINARY_HEADER_BYTES, true);
    if (
      triangleCount > 0 &&
      buffer.byteLength === BINARY_MIN_BYTES + BINARY_TRIANGLE_BYTES * triangleCount
    ) {
      return parseBinaryStl(buffer, triangleCount);
    }
  }

  const text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  return parseAsciiStl(text);
}
