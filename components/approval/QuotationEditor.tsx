"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SlotConflict } from "@/lib/scheduling/slot-conflict";
import { formatIdr } from "@/lib/utils/money";
import { utcDateToWibLocalInput, wibLocalToUtcDate } from "@/lib/utils/time";
import { SlotConflictNotice } from "./SlotConflictNotice";

export type PrinterOption = {
  id: string;
  name: string;
  brand: string;
  model: string;
  build_volume_mm: string;
};

type QuotationEditorProps = {
  quotationId: string;
  currentPriceIdr: number;
  priceCeilingIdr: number;
  currentPrinterId: string | null;
  currentProposedStart: string | null;
  activePrinters: PrinterOption[];
  onSaved: () => void;
  onCancel: () => void;
};

export function QuotationEditor({
  quotationId,
  currentPriceIdr,
  priceCeilingIdr,
  currentPrinterId,
  currentProposedStart,
  activePrinters,
  onSaved,
  onCancel,
}: QuotationEditorProps) {
  const [priceIdr, setPriceIdr] = useState<string>(String(currentPriceIdr));
  const [printerId, setPrinterId] = useState<string>(
    currentPrinterId ?? activePrinters[0]?.id ?? ""
  );
  const [startLocal, setStartLocal] = useState<string>(() =>
    currentProposedStart
      ? utcDateToWibLocalInput(currentProposedStart)
      : utcDateToWibLocalInput(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [conflict, setConflict] = useState<SlotConflict | null>(null);

  // Jam diperiksa saat dipilih, jadi penjual tidak perlu menyimpan dulu.
  useEffect(() => {
    setConflict(null);
    const start = wibLocalToUtcDate(startLocal);
    if (!printerId || Number.isNaN(start.getTime())) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const query = new URLSearchParams({
          printer_id: printerId,
          start: start.toISOString(),
        });
        const res = await fetch(`/api/quotations/${quotationId}/slot?${query}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { conflict: SlotConflict | null };
          setConflict(data.conflict);
        }
      } catch {
        // Server tetap memeriksa bentrok saat disimpan.
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [quotationId, printerId, startLocal]);

  const selectedPrinterName =
    activePrinters.find((p) => p.id === printerId)?.name ?? "Pilih mesin";

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const parsedPrice = Number.parseInt(priceIdr, 10);
    if (!Number.isInteger(parsedPrice) || parsedPrice <= 0) {
      setErrorMsg("Harga maksimal harus berupa bilangan bulat lebih dari 0.");
      return;
    }

    if (parsedPrice > priceCeilingIdr) {
      setErrorMsg(
        `Harga maksimal hanya bisa diturunkan dari ${formatIdr(priceCeilingIdr)}.`
      );
      return;
    }

    const utcStart = wibLocalToUtcDate(startLocal);
    if (Number.isNaN(utcStart.getTime())) {
      setErrorMsg("Format waktu mulai jadwal tidak valid.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch(`/api/quotations/${quotationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          max_price_idr: parsedPrice,
          ...(printerId ? { printer_id: printerId } : {}),
          proposed_start: utcStart.toISOString(),
        }),
      });

      const data = (await res.json()) as {
        error?: {
          message?: string;
          details?: { conflict?: SlotConflict };
        };
      };

      if (!res.ok) {
        if (data.error?.details?.conflict) {
          setConflict(data.error.details.conflict);
        } else {
          setErrorMsg(data.error?.message ?? "Gagal menyimpan perubahan.");
        }
        return;
      }

      toast.success("Perubahan disimpan.");
      onSaved();
    } catch {
      setErrorMsg("Tidak dapat terhubung ke server.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="space-y-4 rounded-xl bg-neutral-100 p-4"
    >
      <div className="text-sm font-semibold text-neutral-900">
        Ubah harga, mesin, atau jam mulai
      </div>

      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="edit-price">Harga maksimal (Rp)</Label>
          <Input
            id="edit-price"
            type="number"
            min={1000}
            max={priceCeilingIdr}
            step={500}
            value={priceIdr}
            onChange={(e) => setPriceIdr(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Paling tinggi {formatIdr(priceCeilingIdr)} dari hitungan agen
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-printer">Mesin</Label>
          <Select
            value={printerId}
            onValueChange={(val) => {
              if (val) setPrinterId(val);
            }}
          >
            <SelectTrigger id="edit-printer" className="w-full bg-white">
              <SelectValue>{selectedPrinterName}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {activePrinters.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name} ({p.build_volume_mm} mm)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="edit-start">Mulai cetak (WIB)</Label>
        <Input
          id="edit-start"
          type="datetime-local"
          value={startLocal}
          onChange={(e) => setStartLocal(e.target.value)}
          className="bg-white"
        />
      </div>

      {conflict && (
        <SlotConflictNotice
          conflict={conflict}
          busy={isSaving}
          onPick={(slot) => {
            setPrinterId(slot.printer_id);
            setStartLocal(utcDateToWibLocalInput(slot.start));
          }}
        />
      )}

      {errorMsg && (
        <div
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCancel}
          disabled={isSaving}
        >
          Batal
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={isSaving || conflict !== null}
        >
          {isSaving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          Simpan perubahan
        </Button>
      </div>
    </form>
  );
}
