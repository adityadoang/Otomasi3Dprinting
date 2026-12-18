"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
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
import { cn } from "@/lib/utils";
import { downPaymentOf } from "@/lib/payments/balance";
import { formatIdr } from "@/lib/utils/money";
import { QuotationEditor, type PrinterOption } from "./QuotationEditor";

export type QuotationItem = {
  id: string;
  quotation_code: string;
  order_id: string;
  agent_run_id: string;
  status: string;
  material_code: string;
  color_name: string;
  quantity: number;
  filament_grams_total: number;
  print_minutes_total: number;
  printer: { id: string; name: string } | null;
  proposed_start: string | null;
  proposed_end: string | null;
  hpp_idr: number;
  rounded_price_idr: number;
  max_filament_grams: number;
  max_print_minutes: number;
  price_ceiling_idr: number;
  max_price_idr: number;
  has_custom_components?: boolean;
  final_price_idr: number | null;
  margin_percent: number;
  reasoning_summary: string;
  reject_reason: string | null;
  approved_by: string | null;
  approved_at: string | null;
};

const DECISIONS = {
  approve: {
    title: "Setujui dan kirim tagihan",
    description:
      "Pembeli langsung melihat harga maksimal ini dan bisa membayar. Mesin dan stok baru dipesan setelah pembayaran masuk.",
    label: "Catatan (boleh kosong)",
    field: "note",
    submit: "Setujui dan kirim tagihan",
    done: "Disetujui. Tagihan sudah terkirim ke pembeli.",
  },
  reject: {
    title: "Tolak penawaran",
    description:
      "Pesanan kembali ke status Perlu diubah dan agen bisa dijalankan lagi. Tidak ada mesin atau stok yang terpakai.",
    label: "Alasan penolakan",
    field: "reason",
    submit: "Tolak penawaran",
    done: "Penawaran ditolak.",
  },
} as const;

type Decision = keyof typeof DECISIONS;

export function ApprovalGate({
  quotation,
  activePrinters,
  onActionComplete,
}: {
  quotation: QuotationItem;
  activePrinters: PrinterOption[];
  onActionComplete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pending = quotation.status === "PENDING_APPROVAL";
  const dialog = decision && DECISIONS[decision];

  function choose(next: Decision | null) {
    setError(null);
    setDecision(next);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision || !dialog) return;
    const text = String(
      new FormData(event.currentTarget).get("text") ?? ""
    ).trim();
    setError(null);
    setBusy(true);
    try {
      await postJson(`/api/quotations/${quotation.id}/${decision}`, {
        [dialog.field]: text || undefined,
      });
      toast.success(dialog.done);
      setDecision(null);
      onActionComplete();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel>
      <PanelTitle aside={<StatusBadge status={quotation.status} />}>
        Keputusanmu
      </PanelTitle>
      <p className="text-sm text-neutral-600">{quotation.reasoning_summary}</p>

      {quotation.reject_reason && (
        <p className="mt-4 rounded-xl bg-red-100 p-3 text-sm text-red-700">
          Ditolak karena: {quotation.reject_reason}
        </p>
      )}

      {pending && (
        <>
          <div className="mt-5 flex items-baseline justify-between gap-4 border-t pt-5">
            <p className="text-sm text-neutral-600">Tagihan maksimal</p>
            <p className="text-xl font-semibold">
              {formatIdr(quotation.max_price_idr)}
            </p>
          </div>
          <p className="mt-1 mb-5 text-xs text-ink-soft">
            Pembeli memilih DP {formatIdr(downPaymentOf(quotation.max_price_idr))}{" "}
            atau bayar lunas
          </p>

          {editing ? (
            <QuotationEditor
              quotationId={quotation.id}
              currentPriceIdr={quotation.max_price_idr}
              priceCeilingIdr={quotation.price_ceiling_idr}
              currentPrinterId={quotation.printer?.id ?? null}
              currentProposedStart={quotation.proposed_start}
              activePrinters={activePrinters}
              onSaved={() => {
                setEditing(false);
                onActionComplete();
              }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => choose("approve")}
                className={cn(pillPrimary, "w-full")}
              >
                Setujui dan kirim tagihan
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className={cn(pillOutline, "flex-1")}
                >
                  Ubah estimasi
                </button>
                <button
                  type="button"
                  onClick={() => choose("reject")}
                  className="min-h-11 rounded-full px-6 text-sm font-medium text-red-700 transition-colors hover:bg-red-50"
                >
                  Tolak
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => !open && choose(null)}
      >
        <DialogContent>
          {dialog && (
            <form onSubmit={submit} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{dialog.title}</DialogTitle>
                <DialogDescription>{dialog.description}</DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="decision-text">{dialog.label}</Label>
                <Textarea
                  id="decision-text"
                  name="text"
                  rows={3}
                  required={decision === "reject"}
                  minLength={decision === "reject" ? 3 : undefined}
                />
              </div>
              <FormError message={error} />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => choose(null)}
                  className={pillOutline}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={cn(
                    pillPrimary,
                    decision === "reject" && "bg-red-700 hover:bg-red-800"
                  )}
                >
                  {busy && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  )}
                  {dialog.submit}
                </button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
