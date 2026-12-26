"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { FormError, pillOutline, pillPrimary } from "@/components/shared/ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { postJson } from "@/lib/client/post-json";
import { cn } from "@/lib/utils";
import { WasteField } from "./WasteField";

/** Tombol dan dialog untuk menolak atau membatalkan pesanan dengan alasan. */
export function RejectOrderDialog({
  orderId,
  label,
  description,
  done,
  defaultReason = "",
  askWaste = false,
  onRejected,
}: {
  orderId: string;
  label: string;
  description: string;
  done: string;
  defaultReason?: string;
  askWaste?: boolean;
  onRejected: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setBusy(true);
    try {
      await postJson(`/api/orders/${orderId}/reject`, {
        reason: String(form.get("reason") ?? ""),
        ...(askWaste ? { wasted_grams: Number(form.get("wasted")) } : {}),
      });
      toast.success(done);
      setOpen(false);
      onRejected();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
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
        className={cn(pillOutline, "w-full text-red-700")}
      >
        {label}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{label}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="reject-reason">Alasan untuk pembeli</Label>
              <Textarea
                id="reject-reason"
                name="reason"
                rows={4}
                required
                minLength={3}
                maxLength={500}
                defaultValue={defaultReason.slice(0, 500)}
              />
            </div>
            {askWaste && <WasteField id="reject-waste" />}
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
                type="submit"
                disabled={busy}
                className={cn(pillPrimary, "bg-red-700 hover:bg-red-800")}
              >
                {busy && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                )}
                {label}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
