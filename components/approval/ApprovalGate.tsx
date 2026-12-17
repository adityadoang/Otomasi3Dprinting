"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pencil,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { formatIdr } from "@/lib/utils/money";
import { formatWibDateTime } from "@/lib/utils/time";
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
  margin_percent: number;
  reasoning_summary: string;
  reject_reason: string | null;
  approved_by: string | null;
  approved_at: string | null;
};

export function ApprovalGate({
  quotation,
  activePrinters,
  onActionComplete,
}: {
  quotation: QuotationItem;
  activePrinters: PrinterOption[];
  onActionComplete: () => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [ownerName, setOwnerName] = useState("Rina");
  const [approveNote, setApproveNote] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isPending = quotation.status === "PENDING_APPROVAL";

  async function handleApprove() {
    if (!ownerName.trim()) {
      setActionError("Nama pemilik (demo) wajib diisi.");
      return;
    }

    setActionError(null);
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/quotations/${quotation.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approved_by: ownerName.trim(),
          note: approveNote.trim() || undefined,
        }),
      });

      const data = (await res.json()) as {
        error?: { code?: string; message?: string };
      };

      if (!res.ok) {
        const msg =
          data.error?.code === "SLOT_CONFLICT"
            ? `Konflik Jadwal (409 SLOT_CONFLICT): ${data.error.message}`
            : data.error?.code === "INSUFFICIENT_STOCK"
              ? `Stok Tidak Cukup (409 INSUFFICIENT_STOCK): ${data.error.message}`
              : (data.error?.message ?? "Gagal menyetujui quotation.");
        setActionError(msg);
        setApproveOpen(false);
        toast.error(msg);
        return;
      }

      setApproveOpen(false);
      toast.success(
        `Quotation ${quotation.quotation_code} disetujui! Slot mesin terkunci dan stok terreservasi.`
      );
      onActionComplete();
    } catch {
      setActionError("Kesalahan jaringan saat menyetujui quotation.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleReject() {
    if (rejectReason.trim().length < 3) {
      setActionError("Alasan penolakan minimal 3 karakter.");
      return;
    }

    setActionError(null);
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/quotations/${quotation.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rejected_by: ownerName.trim() || "Rina",
          reason: rejectReason.trim(),
        }),
      });

      const data = (await res.json()) as {
        error?: { message?: string };
      };

      if (!res.ok) {
        const msg = data.error?.message ?? "Gagal menolak quotation.";
        setActionError(msg);
        toast.error(msg);
        return;
      }

      setRejectOpen(false);
      toast.info(
        `Quotation ${quotation.quotation_code} ditolak. Pesanan dikembalikan untuk revisi.`
      );
      onActionComplete();
    } catch {
      setActionError("Kesalahan jaringan saat menolak quotation.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="animate-in fade-in slide-in-from-bottom-2 border-violet-200 bg-white shadow-sm duration-300">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-violet-600" />
          <div>
            <CardTitle className="text-base">
              Approval Gate — {quotation.quotation_code}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Agen berhenti di titik kritis ini. Keputusan akhir sepenuhnya di tangan Anda.
            </p>
          </div>
        </div>
        <StatusBadge status={quotation.status} />
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-3">
          <div>
            <div className="text-xs text-muted-foreground">Material &amp; Warna</div>
            <div className="font-medium">
              {quotation.material_code} • {quotation.color_name}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Jumlah</div>
            <div className="font-medium">{quotation.quantity} pcs</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Kebutuhan Filamen</div>
            <div className="font-medium">{quotation.filament_grams_total} g</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Durasi Cetak</div>
            <div className="font-medium">{quotation.print_minutes_total} menit</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">HPP Produksi</div>
            <div className="font-medium">{formatIdr(quotation.hpp_idr)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">
              Harga Jual ({quotation.margin_percent}%)
            </div>
            <div className="text-base font-bold text-slate-900">
              {formatIdr(quotation.rounded_price_idr)}
            </div>
          </div>
        </div>

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-lg border p-3">
            <div className="text-xs text-muted-foreground">Mesin Diusulkan</div>
            <div className="mt-0.5 font-medium">
              {quotation.printer?.name ?? "Belum ada mesin tersedia"}
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <div className="text-xs text-muted-foreground">Jadwal Cetak (WIB)</div>
            <div className="mt-0.5 text-xs font-medium">
              {quotation.proposed_start
                ? `${formatWibDateTime(quotation.proposed_start)} s.d. ${formatWibDateTime(quotation.proposed_end)}`
                : "Belum dijadwalkan"}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-violet-100 bg-violet-50/50 p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-violet-800">
            Ringkasan Alasan Agen
          </div>
          <p className="mt-1 text-sm leading-relaxed text-slate-800">
            {quotation.reasoning_summary}
          </p>
        </div>

        {quotation.reject_reason && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <strong>Alasan Penolakan:</strong> {quotation.reject_reason}
          </div>
        )}

        {actionError && (
          <div
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
            role="alert"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {isPending && isEditing && (
          <QuotationEditor
            quotationId={quotation.id}
            currentPriceIdr={quotation.rounded_price_idr}
            currentPrinterId={quotation.printer?.id ?? null}
            currentProposedStart={quotation.proposed_start}
            activePrinters={activePrinters}
            onSaved={() => {
              setIsEditing(false);
              onActionComplete();
            }}
            onCancel={() => setIsEditing(false)}
          />
        )}

        {isPending && (
          <>
            <Separator />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsEditing((prev) => !prev)}
                className="gap-1.5"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>{isEditing ? "Tutup Editor" : "Edit Harga / Slot"}</span>
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setActionError(null);
                    setRejectOpen(true);
                  }}
                  className="gap-1.5"
                >
                  <XCircle className="h-4 w-4" />
                  <span>Reject</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setActionError(null);
                    setApproveOpen(true);
                  }}
                  className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Approve</span>
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>

      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi Persetujuan Quotation</DialogTitle>
            <DialogDescription>
              Menyetujui akan mengunci jadwal mesin secara permanen, mereservasi stok filamen, dan menyiapkan quotation final.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="approve-owner">Nama pemilik (demo)</Label>
              <Input
                id="approve-owner"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Contoh: Rina"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="approve-note">Catatan Persetujuan (Opsional)</Label>
              <Textarea
                id="approve-note"
                rows={2}
                value={approveNote}
                onChange={(e) => setApproveNote(e.target.value)}
                placeholder="Contoh: Harga disetujui, lanjutkan produksi."
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setApproveOpen(false)}
              disabled={isSubmitting}
            >
              Batal
            </Button>
            <Button
              type="button"
              onClick={handleApprove}
              disabled={isSubmitting}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {isSubmitting && (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              )}
              Ya, Setujui &amp; Kunci Jadwal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak Draf Quotation</DialogTitle>
            <DialogDescription>
              Pesanan akan dikembalikan ke status Perlu Revisi tanpa mengunci jadwal mesin atau mengurangi stok.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="reject-owner">Nama pemilik (demo)</Label>
              <Input
                id="reject-owner"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reject-reason">Alasan Penolakan (Wajib)</Label>
              <Textarea
                id="reject-reason"
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Contoh: Harga terlalu rendah untuk pesanan mendesak."
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRejectOpen(false)}
              disabled={isSubmitting}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleReject}
              disabled={isSubmitting}
            >
              {isSubmitting && (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              )}
              Tolak Quotation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
