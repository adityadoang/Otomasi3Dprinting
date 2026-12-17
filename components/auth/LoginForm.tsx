"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { FormError, pillPrimary } from "@/components/shared/ui";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/post-json";
import { cn } from "@/lib/utils";
import { AuthFrame } from "./AuthFrame";
import { PasswordInput } from "./PasswordInput";

export function LoginForm({ nextPath }: { nextPath: string | null }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await postJson<{ role: string }>(
        "/api/auth/login",
        Object.fromEntries(new FormData(event.currentTarget))
      );
      window.location.assign(
        nextPath ?? (user.role === "SELLER" ? "/dashboard" : "/orders")
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal masuk. Coba lagi.");
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title="Masuk ke PrintFlow"
      description="Pakai akun yang kamu pakai memesan, supaya hanya kamu yang melihat pesananmu"
      asideTitle="Lihat pesananmu sampai lapisan terakhir"
      asideText="Setiap pesanan menampilkan kemajuan cetak, jam selesai, dan harga akhirnya"
      switchText="Belum punya akun?"
      switchLabel="Daftar"
      switchHref={
        nextPath
          ? `/register?next=${encodeURIComponent(nextPath)}`
          : "/register"
      }
    >
      <form onSubmit={submit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Kata sandi</Label>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            required
          />
        </div>
        <FormError message={error} />
        <button
          type="submit"
          disabled={busy}
          className={cn(pillPrimary, "min-h-12 w-full")}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {busy ? "Memeriksa" : "Masuk"}
        </button>
      </form>
    </AuthFrame>
  );
}
