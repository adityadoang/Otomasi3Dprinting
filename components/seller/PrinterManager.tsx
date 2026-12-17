"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  FormError,
  Panel,
  PanelTitle,
  pillOutline,
  pillPrimary,
} from "@/components/shared/ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ManagedPrinter } from "@/lib/printers/service";
import { cn } from "@/lib/utils";
import { MATERIAL_LABEL, PRINTER_STATUS_LABEL } from "@/lib/utils/labels";

const ALL_MATERIALS = ["PLA", "PETG", "ABS", "RESIN_STD"] as const;
const STATUS_OPTIONS = [
  { value: "ACTIVE", label: PRINTER_STATUS_LABEL.ACTIVE },
  { value: "MAINTENANCE", label: PRINTER_STATUS_LABEL.MAINTENANCE },
  { value: "OFFLINE", label: PRINTER_STATUS_LABEL.OFFLINE },
] as const;

const STATUS_BADGE_CLASS: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800",
  MAINTENANCE: "bg-amber-100 text-amber-900",
  OFFLINE: "bg-red-100 text-red-700",
};

function PrinterFormDialog({
  printer,
  onClose,
}: {
  printer: ManagedPrinter | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const isEdit = printer !== null;
  const [name, setName] = useState(printer?.name ?? "");
  const [brand, setBrand] = useState(printer?.brand ?? "");
  const [model, setModel] = useState(printer?.model ?? "");
  const [status, setStatus] = useState<string>(printer?.status ?? "ACTIVE");
  const [materials, setMaterials] = useState<string[]>(
    printer?.supported_materials ?? ["PLA"]
  );
  const [powerWatt, setPowerWatt] = useState(String(printer?.power_watt ?? 150));
  const [buildVolume, setBuildVolume] = useState(
    printer?.build_volume_mm ?? "256x256x256"
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleMaterial(code: string) {
    setMaterials((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (materials.length === 0) {
      setError("Pilih minimal satu bahan yang didukung.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(
        isEdit ? `/api/printers/${printer.id}` : "/api/printers",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            brand: brand.trim(),
            model: model.trim(),
            status,
            supported_materials: materials,
            power_watt: Number(powerWatt),
            build_volume_mm: buildVolume.trim(),
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message ?? "Gagal menyimpan data mesin.");
      }
      toast.success(isEdit ? "Data mesin diperbarui." : "Mesin baru ditambahkan.");
      onClose();
      router.refresh();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Gagal menyimpan data mesin."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? `Ubah ${printer.name}` : "Tambah mesin"}</DialogTitle>
          <DialogDescription>
            Hanya mesin berstatus Ready yang tampil di halaman pembeli.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="printer-name">Nama mesin</Label>
              <Input
                id="printer-name"
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mis. Bambu A1 #2"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="printer-brand">Merek</Label>
              <Input
                id="printer-brand"
                required
                maxLength={50}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Bambu Lab"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="printer-model">Model</Label>
              <Input
                id="printer-model"
                required
                maxLength={100}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="A1"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="printer-status">Status mesin</Label>
              <select
                id="printer-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="h-10 w-full rounded-xl border border-neutral-300 bg-white px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="printer-power">Daya (Watt)</Label>
              <Input
                id="printer-power"
                type="number"
                required
                min={10}
                max={5000}
                value={powerWatt}
                onChange={(e) => setPowerWatt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="printer-volume">Area cetak (mm)</Label>
              <Input
                id="printer-volume"
                required
                maxLength={50}
                value={buildVolume}
                onChange={(e) => setBuildVolume(e.target.value)}
                placeholder="256x256x256"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Bahan yang didukung</Label>
            <div className="flex flex-wrap gap-2">
              {ALL_MATERIALS.map((code) => {
                const active = materials.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => toggleMaterial(code)}
                    aria-pressed={active}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "border-ink bg-ink text-white"
                        : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100"
                    )}
                  >
                    {MATERIAL_LABEL[code]}
                  </button>
                );
              })}
            </div>
          </div>

          <FormError message={error} />

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={pillOutline}>
              Batal
            </button>
            <button type="submit" disabled={busy} className={pillPrimary}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {isEdit ? "Simpan perubahan" : "Tambah mesin"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PrinterManager({ printers }: { printers: ManagedPrinter[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<ManagedPrinter | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleStatusChange(printer: ManagedPrinter, nextStatus: string) {
    if (nextStatus === printer.status) return;
    setBusyId(printer.id);
    try {
      const res = await fetch(`/api/printers/${printer.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message ?? "Gagal mengubah status mesin.");
      }
      toast.success(
        `${printer.name} diubah ke ${PRINTER_STATUS_LABEL[nextStatus] ?? nextStatus}.`
      );
      router.refresh();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengubah status mesin."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(printer: ManagedPrinter) {
    setBusyId(printer.id);
    try {
      const res = await fetch(`/api/printers/${printer.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message ?? "Gagal menghapus mesin.");
      }
      toast.success(`${printer.name} dihapus.`);
      router.refresh();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghapus mesin."
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Panel>
      <PanelTitle
        aside={
          <Button
            type="button"
            size="sm"
            onClick={() => setEditing("new")}
            className="gap-1.5 rounded-full"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Tambah mesin
          </Button>
        }
      >
        Daftar &amp; status mesin
      </PanelTitle>
      <p className="mb-4 text-sm text-neutral-600">
        Hanya mesin berstatus <strong>Ready</strong> yang ditampilkan ke pembeli
        dan bisa dijadwalkan oleh agen. Mesin berstatus{" "}
        <strong>Sedang diperbaiki</strong> atau <strong>Rusak</strong>{" "}
        disembunyikan dari sisi pembeli.
      </p>

      <div className="divide-y">
        {printers.map((printer) => {
          const isBusy = busyId === printer.id;
          return (
            <div
              key={printer.id}
              className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{printer.name}</p>
                  <span
                    className={cn(
                      "inline-flex h-6 items-center rounded-lg px-2 text-xs font-medium",
                      STATUS_BADGE_CLASS[printer.status] ??
                        "bg-neutral-100 text-neutral-700"
                    )}
                  >
                    {PRINTER_STATUS_LABEL[printer.status] ?? printer.status}
                  </span>
                </div>
                <p className="text-xs text-ink-soft">
                  {printer.brand} {printer.model} • {printer.build_volume_mm} mm •{" "}
                  {printer.power_watt} W •{" "}
                  {printer.supported_materials
                    .map((m) => MATERIAL_LABEL[m])
                    .join(", ")}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`status-${printer.id}`}>
                  Status {printer.name}
                </label>
                <select
                  id={`status-${printer.id}`}
                  value={printer.status}
                  disabled={isBusy}
                  onChange={(e) => handleStatusChange(printer, e.target.value)}
                  className="h-9 rounded-full border border-neutral-300 bg-white px-3 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isBusy}
                  onClick={() => setEditing(printer)}
                  className="gap-1 rounded-full"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden />
                  Ubah
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isBusy || printer.in_use_count > 0}
                  title={
                    printer.in_use_count > 0
                      ? "Sudah dipakai pesanan; ubah status menjadi Rusak untuk menonaktifkan."
                      : "Hapus mesin"
                  }
                  onClick={() => handleDelete(printer)}
                  className="gap-1 rounded-full text-red-700 hover:bg-red-50 hover:text-red-800 disabled:text-neutral-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  Hapus
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {editing !== null && (
        <PrinterFormDialog
          printer={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </Panel>
  );
}
