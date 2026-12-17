import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/LoginForm";
import { getCurrentUser } from "@/lib/auth/current-user";
import { safeNextPath } from "@/lib/auth/session-token";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const requested = Array.isArray(next) ? next[0] : next;
  const nextPath = requested ? safeNextPath(requested) : null;
  const user = await getCurrentUser().catch(() => null);
  if (user) {
    redirect(nextPath ?? (user.role === "SELLER" ? "/dashboard" : "/orders"));
  }
  return <LoginForm nextPath={nextPath} />;
}
