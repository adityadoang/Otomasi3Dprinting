import { beforeEach, describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  createSessionToken,
  readSessionToken,
  safeNextPath,
  SESSION_MAX_AGE_SECONDS,
} from "@/lib/auth/session-token";

const USER_ID = "00000000-0000-4000-8000-000000000001";

describe("Sesi login", () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = "rahasia-khusus-tes-minimal-32-karakter";
  });

  it("menerima token sah dan menolak token yang diubah atau kedaluwarsa", () => {
    const token = createSessionToken(USER_ID);
    expect(readSessionToken(token)).toBe(USER_ID);

    const otherId = USER_ID.replace(/1$/, "2");
    expect(readSessionToken(token.replace(USER_ID, otherId))).toBeNull();
    expect(readSessionToken(`${token.slice(0, -2)}xx`)).toBeNull();
    expect(readSessionToken("sampah")).toBeNull();

    const later = Date.now() + SESSION_MAX_AGE_SECONDS * 1000 + 1000;
    expect(readSessionToken(token, later)).toBeNull();
  });

  it("menolak token dari AUTH_SECRET lain dan rahasia yang terlalu pendek", () => {
    const token = createSessionToken(USER_ID);
    process.env.AUTH_SECRET = "rahasia-lain-yang-juga-32-karakter-lebih";
    expect(readSessionToken(token)).toBeNull();
    process.env.AUTH_SECRET = "pendek";
    expect(() => createSessionToken(USER_ID)).toThrow(/AUTH_SECRET/);
  });

  it("hanya mengizinkan tujuan di dalam aplikasi", () => {
    expect(safeNextPath("/orders/new")).toBe("/orders/new");
    for (const bad of ["//jahat.test", "/\\jahat.test", "https://jahat.test", "/\t/jahat.test", null]) {
      expect(safeNextPath(bad)).toBe("/orders");
    }
  });

  it("memverifikasi kata sandi dengan hash ber-salt", async () => {
    const hash = await hashPassword("benar");
    expect(hash).not.toBe(await hashPassword("benar"));
    expect(await verifyPassword("benar", hash)).toBe(true);
    expect(await verifyPassword("salah", hash)).toBe(false);
  });
});
