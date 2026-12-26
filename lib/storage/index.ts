import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { get, put } from "@vercel/blob";
import { AppError, ERROR_CODES } from "@/lib/errors";

export const FILE_URL_PREFIX = "/api/files/";
const BLOB_PREFIX = "uploads/";
const NAME_PATTERN = /^[0-9a-f-]{36}(-[a-z]+)?\.(stl|obj|glb|png|jpg|webp)$/;

const CONTENT_TYPES: Record<string, string> = {
  ".stl": "model/stl",
  ".obj": "text/plain; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
};

export type StorageMode = "blob" | "local";

/**
 * Filesystem Vercel tidak permanen, jadi di sana file wajib masuk Vercel Blob.
 * Di mesin lokal file disimpan di folder .uploads.
 */
export function getStorageMode(): StorageMode {
  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return "blob";
  }
  if (process.env.VERCEL) {
    throw new AppError(
      ERROR_CODES.STORAGE_UNAVAILABLE,
      "Penyimpanan file belum dikonfigurasi. Hubungkan Vercel Blob (private) agar BLOB_READ_WRITE_TOKEN tersedia.",
      503
    );
  }
  return "local";
}

/** Tempat hasil model sebelum dipindah ke .uploads. Hanya dibaca. */
function legacyDir(): string {
  return path.resolve(process.cwd(), "public", "uploads");
}

async function readIfExists(file: string) {
  try {
    return new Uint8Array(await fs.readFile(file));
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

function localDir(): string {
  return path.resolve(process.cwd(), ".uploads");
}

export function isValidStoredName(name: string): boolean {
  return NAME_PATTERN.test(name);
}

export function contentTypeFor(name: string): string {
  return CONTENT_TYPES[path.extname(name)] ?? "application/octet-stream";
}

export function newStoredName(ext: string, suffix = ""): string {
  return `${crypto.randomUUID()}${suffix}${ext}`;
}

export function toStoredUrl(name: string): string {
  return `${FILE_URL_PREFIX}${name}`;
}

export function toBlobPathname(name: string): string {
  return `${BLOB_PREFIX}${name}`;
}

/** Menyimpan file dan mengembalikan URL yang dilayani /api/files/[name]. */
export async function saveFile(name: string, data: Buffer): Promise<string> {
  if (!isValidStoredName(name)) {
    throw new Error(`Nama file penyimpanan tidak valid: ${name}`);
  }
  if (getStorageMode() === "blob") {
    await put(toBlobPathname(name), data, {
      access: "private",
      contentType: contentTypeFor(name),
    });
  } else {
    await fs.mkdir(localDir(), { recursive: true });
    await fs.writeFile(path.join(localDir(), name), data);
  }
  return toStoredUrl(name);
}

export async function openFile(
  name: string
): Promise<ReadableStream<Uint8Array> | Uint8Array<ArrayBuffer> | null> {
  if (!isValidStoredName(name)) {
    return null;
  }
  if (getStorageMode() === "blob") {
    const result = await get(toBlobPathname(name), { access: "private" });
    return result?.statusCode === 200 ? result.stream : null;
  }
  return (
    (await readIfExists(path.join(localDir(), name))) ??
    readIfExists(path.join(legacyDir(), name))
  );
}

export async function readFileByName(name: string): Promise<Buffer | null> {
  const opened = await openFile(name);
  if (!opened) {
    return null;
  }
  return Buffer.from(await new Response(opened).arrayBuffer());
}

/** Membaca file dari storage_path: file unggahan atau contoh di public/seed. */
export async function readByStoragePath(
  storagePath: string
): Promise<Buffer | null> {
  if (storagePath.startsWith(FILE_URL_PREFIX)) {
    return readFileByName(storagePath.slice(FILE_URL_PREFIX.length));
  }
  const seedDir = path.resolve(process.cwd(), "public", "seed");
  const fullPath = path.resolve(
    process.cwd(),
    "public",
    storagePath.replace(/^[/\\]+/, "")
  );
  if (!fullPath.startsWith(seedDir + path.sep)) {
    return null;
  }
  return fs.readFile(fullPath).catch(() => null);
}
