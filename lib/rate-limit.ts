import { AppError, ERROR_CODES } from "@/lib/errors";

type RateEntry = {
  count: number;
  resetAt: number;
};

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 10;
const MAX_KEYS = 5_000;

const globalForRateLimit = globalThis as unknown as {
  rateMap?: Map<string, RateEntry>;
};

const rateMap = globalForRateLimit.rateMap ?? new Map<string, RateEntry>();
if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.rateMap = rateMap;
}

/**
 * Cloudflare menulis cf-connecting-ip sendiri. Tanpa Cloudflare dipakai entri
 * terakhir x-forwarded-for, karena entri di depannya bisa dikarang pengirim.
 */
export function getClientIp(request: Request): string {
  const cloudflareIp = request.headers.get("cf-connecting-ip")?.trim();
  const forwardedIp = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .pop()
    ?.trim();
  return cloudflareIp || forwardedIp || "local";
}

function removeExpired(now: number) {
  for (const [key, entry] of rateMap) {
    if (now >= entry.resetAt) {
      rateMap.delete(key);
    }
  }
}

/** Batas per menit per kunci, misalnya `login:1.2.3.4`. Berlaku per instance. */
export function checkRateLimit(
  key: string,
  maxRequests = MAX_REQUESTS_PER_WINDOW
): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const entry = rateMap.get(key);

  if (!entry || now >= entry.resetAt) {
    if (rateMap.size >= MAX_KEYS) {
      removeExpired(now);
    }
    rateMap.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/** Sama dengan checkRateLimit, tetapi melempar 429 bila sudah penuh. */
export function assertRateLimit(
  key: string,
  subject: string,
  maxRequests = MAX_REQUESTS_PER_WINDOW
) {
  const { allowed, retryAfterSeconds } = checkRateLimit(key, maxRequests);
  if (!allowed) {
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      `Terlalu banyak ${subject}. Coba lagi dalam ${retryAfterSeconds} detik.`,
      429
    );
  }
}

export function clearRateLimit(key: string) {
  rateMap.delete(key);
}
