import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getCurrentUser } from "@/lib/auth/current-user";
import { safeNextPath } from "@/lib/auth/session-token";
import { isDemoModeEnabled } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Daftar akun" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(
    (Array.isArray(next) ? next[0] : next) ?? "/orders/new",
  );
  const user = await getCurrentUser().catch(() => null);
  if (user) {
    redirect(nextPath);
  }
  return <RegisterForm nextPath={nextPath} isDemo={isDemoModeEnabled()} />;
}
