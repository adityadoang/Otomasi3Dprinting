import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { setSessionCookie } from "@/lib/auth/session-cookie";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(150),
  password: z.string().min(1).max(200),
});

// Dipakai saat email tidak terdaftar agar waktu respons tidak membocorkannya.
const dummyHash = hashPassword("akun-tidak-terdaftar");

export async function POST(request: NextRequest) {
  try {
    const rateCheck = checkRateLimit(`login:${getClientIp(request)}`);
    if (!rateCheck.allowed) {
      throw new AppError(
        ERROR_CODES.RATE_LIMITED,
        `Terlalu banyak percobaan masuk. Coba lagi dalam ${rateCheck.retryAfterSeconds} detik.`,
        429
      );
    }

    const parsed = loginSchema.safeParse(
      await request.json().catch(() => null)
    );
    if (!parsed.success) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Isi email dan kata sandi dengan benar.",
        400
      );
    }

    const user = await db.user.findUnique({
      where: { email: parsed.data.email },
    });
    const valid = await verifyPassword(
      parsed.data.password,
      user?.password_hash ?? (await dummyHash)
    );
    if (!user || !valid) {
      throw new AppError(
        ERROR_CODES.UNAUTHORIZED,
        "Email atau kata sandi salah.",
        401
      );
    }

    const response = NextResponse.json({ name: user.name, role: user.role });
    setSessionCookie(response, request, user.id);
    return response;
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
