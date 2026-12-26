import { AppError, ERROR_CODES } from "@/lib/errors";
import { checkRateLimit, clearRateLimit } from "@/lib/rate-limit";

const MAX_PER_ACCOUNT_AND_IP = 5;
// Longgar karena satu jaringan kampus bisa memakai IP yang sama.
const MAX_PER_IP = 30;
// Penahan terakhir bila IP bisa dipalsukan. Lebih longgar supaya orang lain
// tidak mudah mengunci akun.
const MAX_PER_ACCOUNT = 30;

/** Mencatat satu percobaan masuk. Mengembalikan fungsi untuk masuk yang berhasil. */
export function countLoginAttempt(email: string, ip: string): () => void {
  const pairKey = `login:${email}|${ip}`;
  const limits: [string, number][] = [
    [pairKey, MAX_PER_ACCOUNT_AND_IP],
    [`login-ip:${ip}`, MAX_PER_IP],
    [`login-email:${email}`, MAX_PER_ACCOUNT],
  ];
  for (const [key, max] of limits) {
    const { allowed, retryAfterSeconds } = checkRateLimit(key, max);
    if (!allowed) {
      throw new AppError(
        ERROR_CODES.RATE_LIMITED,
        `Terlalu banyak percobaan masuk. Coba lagi dalam ${retryAfterSeconds} detik.`,
        429
      );
    }
  }
  return () => clearRateLimit(pairKey);
}
