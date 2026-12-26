"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  FormError,
  Panel,
  PanelTitle,
  pillOutline,
  pillPrimary,
} from "@/components/shared/ui";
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
import type { Feasibility } from "@/lib/orders/feasibility";
import { cn } from "@/lib/utils";

/** Saran kelayakan dari sistem. Penjual yang memutuskan menolak atau tidak. */
export function FeasibilityPanel({
  orderId,
  feasibility,
  onRejected,
}: {
  orderId: string;
  feasibility: Feasibility & { measured: boolean };
  onRejected: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { can_schedule, measured, reasons } = feasibility;
  const discouraged = reasons.length > 0;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
    setError(null);
    setBusy(true);
    try {
      await postJson(`/api/orders/${orderId}/reject`, { reason });
      toast.success("Pesanan ditolak. Pembeli bisa membaca alasannya.");
      setOpen(false);
      onRejected();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menolak pesanan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel>
      <PanelTitle
        aside={
          <span
            className={cn(
              "inline-flex h-6 items-center rounded-lg px-2 font-medium",
              discouraged
                ? "bg-red-100 text-red-700"
                : measured
                  ? "bg-green-100 text-green-800"
                  : "bg-neutral-200 text-neutral-700"
            )}
          >
            {discouraged
              ? "Sebaiknya ditolak"
              : measured
                ? "Bisa dicetak"
                : "Belum diukur"}
          </span>
        }
      >
        Kelayakan
      </PanelTitle>
      {discouraged ? (
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-neutral-700">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-600">
          {measured
            ? "Model muat di mesin, stoknya cukup, dan jadwalnya tersedia."
            : "Ukuran model dibaca saat agen dijalankan."}
        </p>
      )}
      <p className="mt-3 text-xs text-ink-soft">
        {can_schedule
          ? "Ini saran dari sistem. Keputusannya tetap di kamu."
          : "Pesanan ini tidak bisa dijadwalkan karena tidak ada mesin yang memuat modelnya."}
      </p>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className={cn(pillOutline, "mt-4 w-full text-red-700")}
      >
        Tolak pesanan
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Tolak pesanan</DialogTitle>
              <DialogDescription>
                Pesanan langsung dibatalkan dan tidak bisa dibuka lagi. Pembeli
                membaca alasan di bawah ini.
              </DialogDescription>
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
                defaultValue={reasons.join(" ").slice(0, 500)}
              />
            </div>
            <FormError message={error} />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setOpen(false)}
                className={pillOutline}
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className={cn(pillPrimary, "bg-red-700 hover:bg-red-800")}
              >
                {busy && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                )}
                Tolak pesanan
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
