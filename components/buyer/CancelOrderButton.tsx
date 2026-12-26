"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { FormError, pillOutline, pillPrimary } from "@/components/shared/ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { postJson } from "@/lib/client/post-json";
import { cn } from "@/lib/utils";

export function CancelOrderButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      await postJson(`/api/orders/${orderId}/cancel`);
      setOpen(false);
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal membatalkan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className={cn(pillOutline, "w-full text-red-700 max-lg:order-1")}
      >
        Batalkan pesanan
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan pesanan ini?</DialogTitle>
            <DialogDescription>
              Kamu belum membayar, jadi tidak ada biaya. Pesanan yang dibatalkan
              tidak bisa dibuka lagi.
            </DialogDescription>
          </DialogHeader>
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
              className={pillOutline}
            >
              Kembali
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={cancel}
              className={cn(pillPrimary, "bg-red-700 hover:bg-red-800")}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Batalkan pesanan
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
