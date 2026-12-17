import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getStorageMode,
  isValidStoredName,
  newStoredName,
  readByStoragePath,
} from "@/lib/storage";

afterEach(() => vi.unstubAllEnvs());

describe("Penyimpanan file", () => {
  it("menolak nama yang keluar dari folder atau tidak dikenal", () => {
    expect(isValidStoredName(newStoredName(".stl"))).toBe(true);
    expect(isValidStoredName(newStoredName(".png", "-preview"))).toBe(true);
    expect(isValidStoredName("../.env")).toBe(false);
    expect(isValidStoredName("x.html")).toBe(false);
  });

  it("hanya membaca contoh dari public/seed", async () => {
    expect(await readByStoragePath("/seed/models/gantungan_nama.obj")).not.toBeNull();
    expect(await readByStoragePath("/seed/../../package.json")).toBeNull();
    expect(await readByStoragePath("/api/files/../../.env")).toBeNull();
  });

  it("gagal dengan jelas di Vercel bila Blob belum dihubungkan", () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("VERCEL", "1");
    expect(() => getStorageMode()).toThrow(/Vercel Blob/);
    vi.stubEnv("VERCEL", "");
    expect(getStorageMode()).toBe("local");
  });
});
