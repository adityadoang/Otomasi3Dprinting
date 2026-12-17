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

const FIELDS = [
  { name: "name", label: "Nama lengkap", type: "text", autoComplete: "name" },
  {
    name: "phone",
    label: "Nomor WhatsApp",
    type: "tel",
    autoComplete: "tel",
    placeholder: "08xx xxxx xxxx",
    hint: "Dipakai penjual kalau ada yang perlu ditanyakan soal filemu",
  },
  { name: "email", label: "Email", type: "email", autoComplete: "username" },
  {
    name: "password",
    label: "Kata sandi",
    type: "password",
    autoComplete: "new-password",
    hint: "Minimal 8 karakter",
  },
];

export function RegisterForm({
  nextPath,
  isDemo,
}: {
  nextPath: string;
  isDemo: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await postJson(
        "/api/auth/register",
        Object.fromEntries(new FormData(event.currentTarget)),
      );
      window.location.assign(nextPath);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal membuat akun.");
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      title="Buat akun untuk memesan"
      description={
        isDemo
          ? "Aplikasi ini masih demo. Jangan pakai data pribadi atau kata sandi yang kamu pakai di tempat lain."
          : "Setelah ini kamu langsung ke formulir pesanan"
      }
      asideTitle="Kamu membayar setelah tahu harganya"
      asideText="Agen AI menghitung, penjual memeriksa, baru tagihan dikirim"
      switchText="Sudah punya akun?"
      switchLabel="Masuk"
      switchHref={`/login?next=${encodeURIComponent(nextPath)}`}
    >
      <form onSubmit={submit} className="space-y-5">
        {FIELDS.map(({ hint, label, ...field }) => {
          const FieldInput = field.type === "password" ? PasswordInput : Input;
          return (
            <div key={field.name} className="space-y-2">
              <Label htmlFor={field.name}>{label}</Label>
              <FieldInput
                {...field}
                id={field.name}
                minLength={field.type === "password" ? 8 : undefined}
                aria-describedby={hint ? `${field.name}-hint` : undefined}
                required
              />
              {hint && (
                <p id={`${field.name}-hint`} className="text-xs text-ink-soft">
                  {hint}
                </p>
              )}
            </div>
          );
        })}
        <FormError message={error} />
        <button
          type="submit"
          disabled={busy}
          className={cn(pillPrimary, "min-h-12 w-full")}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {busy ? "Membuat akun" : "Buat akun dan lanjut"}
        </button>
      </form>
    </AuthFrame>
  );
}
