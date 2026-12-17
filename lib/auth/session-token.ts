import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "printflow_session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

function getSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim() ?? "";
  if (secret.length < 32) {
    throw new Error(
      "AUTH_SECRET belum diisi atau kurang dari 32 karakter. Lihat bagian Environment Variables di README."
    );
  }
  return secret;
}

function sign(payload: string): Buffer {
  return createHmac("sha256", getSecret()).update(payload).digest();
}

export function createSessionToken(userId: string, now = Date.now()): string {
  const payload = `${userId}.${now + SESSION_MAX_AGE_SECONDS * 1000}`;
  return `${payload}.${sign(payload).toString("base64url")}`;
}

/** Mengembalikan ID pengguna bila tanda tangan sah dan sesi belum kedaluwarsa. */
export function readSessionToken(
  token: string | undefined,
  now = Date.now()
): string | null {
  const parts = token?.split(".") ?? [];
  if (parts.length !== 3) {
    return null;
  }
  const [userId, expiresAt, signature] = parts;
  const expected = sign(`${userId}.${expiresAt}`);
  const actual = Buffer.from(signature, "base64url");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }
  return Number(expiresAt) > now ? userId : null;
}

/** Hanya izinkan tujuan di dalam aplikasi agar login tidak jadi open redirect. */
export function safeNextPath(next: string | null | undefined): string {
  return next && /^\/(?![/\\])/.test(next) && !/[\s\\]/.test(next) ? next : "/orders";
}
