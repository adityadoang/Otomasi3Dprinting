import type { UserRole } from "@prisma/client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { readSessionToken, SESSION_COOKIE } from "./session-token";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  customer_id: string | null;
};

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) {
    return null;
  }
  const userId = readSessionToken(token);
  if (!userId) {
    return null;
  }
  return db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      customer_id: true,
    },
  });
});

/** Untuk route handler: melempar 401 bila belum masuk. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AppError(
      ERROR_CODES.UNAUTHORIZED,
      "Silakan masuk terlebih dahulu.",
      401
    );
  }
  return user;
}

/** Untuk route handler: melempar 403 bila bukan penjual. */
export async function requireSeller(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "SELLER") {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      "Hanya penjual yang dapat melakukan tindakan ini.",
      403
    );
  }
  return user;
}

/** Untuk halaman: arahkan ke login bila belum masuk. */
export async function requirePageUser(nextPath: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  return user;
}

export function requireCustomerId(user: CurrentUser): string {
  if (!user.customer_id) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      "Akun ini belum terhubung ke data pelanggan.",
      403
    );
  }
  return user.customer_id;
}
