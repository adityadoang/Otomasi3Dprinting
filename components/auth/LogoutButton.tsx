"use client";

import { LogOut } from "lucide-react";
import { toast } from "sonner";

export function LogoutButton({ name }: { name: string }) {
  async function handleLogout() {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error();
      window.location.assign("/");
    } catch {
      toast.error("Gagal keluar. Coba lagi.");
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      aria-label={`Keluar dari akun ${name}`}
      title="Keluar"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-neutral-200 hover:text-ink"
    >
      <LogOut className="h-4 w-4" aria-hidden />
    </button>
  );
}
