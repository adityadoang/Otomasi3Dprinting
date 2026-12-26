import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/api/body";
import { hashPassword } from "@/lib/auth/password";
import { setSessionCookie } from "@/lib/auth/session-cookie";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 huruf.").max(100),
  phone: z
    .string()
    .trim()
    .max(25)
    .regex(/^\+?[\d\s-]+$/, "Nomor WhatsApp hanya berisi angka.")
    .refine(
      (v) => v.replace(/\D/g, "").length >= 9,
      "Nomor WhatsApp terlalu pendek."
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Format email tidak valid.")
    .max(150),
  password: z.string().min(8, "Kata sandi minimal 8 karakter.").max(200),
});

export async function POST(request: NextRequest) {
  try {
    const rate = checkRateLimit(`register:${getClientIp(request)}`);
    if (!rate.allowed) {
      throw new AppError(
        ERROR_CODES.RATE_LIMITED,
        `Terlalu banyak percobaan. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        429
      );
    }
    const parsed = registerSchema.safeParse(
      await readJson(request).catch(() => null)
    );
    if (!parsed.success) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        parsed.error.issues[0]?.message ?? "Data akun tidak valid.",
        400
      );
    }

    const { name, phone, email, password } = parsed.data;
    const password_hash = await hashPassword(password);
    const user = await db.user
      .create({
        data: {
          name,
          email,
          password_hash,
          role: "BUYER",
          customer: {
            create: { name, contact: phone, is_synthetic: false },
          },
        },
      })
      .catch((err: unknown) => {
        if ((err as { code?: unknown }).code === "P2002") {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            "Email ini sudah terdaftar. Silakan masuk.",
            409
          );
        }
        throw err;
      });

    const response = NextResponse.json({ name: user.name }, { status: 201 });
    setSessionCookie(response, request, user.id);
    return response;
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
