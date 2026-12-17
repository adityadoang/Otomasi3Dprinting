"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/post-json";
import { MATERIAL_LABEL } from "@/lib/utils/labels";
import type { FilamentItem } from "./InventoryView";

function Field({
  label,
  name,
  ...props
}: { label: string; name: string } & React.ComponentProps<"input">) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`filamen-${name}`}>{label}</Label>
      <Input id={`filamen-${name}`} name={name} required {...props} />
    </div>
  );
}

function FilamentDialog({
  open,
  title,
  description,
  submitLabel,
  onSubmit,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  description: string;
  submitLabel: string;
  onSubmit: (form: FormData) => Promise<string>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setError(null);
    onClose();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      toast.success(await onSubmit(new FormData(event.currentTarget)));
      close();
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {children}
          <FormError message={error} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={close} className={pillOutline}>
              Batal
            </button>
            <button type="submit" disabled={busy} className={pillPrimary}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {submitLabel}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RestockDialog({
  item,
  name,
  onClose,
}: {
  item: FilamentItem;
  name: string;
  onClose: () => void;
}) {
  return (
    <FilamentDialog
      open
      title={`Catat pembelian ${name}`}
      description="Stok bertambah sekarang. Harga baru dipakai untuk penawaran berikutnya."
      submitLabel="Simpan pembelian"
      onClose={onClose}
      onSubmit={async (form) => {
        await postJson(`/api/filaments/${item.id}/restock`, {
          grams: Number(form.get("grams")),
          price_per_spool_idr: Number(form.get("price")),
        });
        return `Stok ${name} sudah ditambah.`;
      }}
    >
      <Field
        label="Berat yang dibeli (gram)"
        name="grams"
        type="number"
        min={1}
        max={100000}
        step="any"
        defaultValue={item.spool_weight_grams}
      />
      <Field
        label={`Harga per gulungan ${item.spool_weight_grams.toLocaleString("id-ID")} g (Rp)`}
        name="price"
        type="number"
        min={1000}
        step={1}
        defaultValue={item.price_per_spool_idr}
      />
    </FilamentDialog>
  );
}

export function AddFilamentDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  return (
    <FilamentDialog
      open={open}
      title="Tambah filamen"
      description="Warna baru langsung bisa dipilih pembeli dan diperiksa agen."
      submitLabel="Simpan filamen"
      onClose={onClose}
      onSubmit={async (form) => {
        await postJson("/api/filaments", {
          material_code: form.get("material"),
          brand: form.get("brand"),
          color_name: form.get("color"),
          color_hex: form.get("hex"),
          stock_grams: Number(form.get("grams")),
          price_per_spool_idr: Number(form.get("price")),
        });
        return "Filamen baru sudah masuk stok.";
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="filamen-material">Bahan</Label>
          <select
            id="filamen-material"
            name="material"
            className="h-12 w-full rounded-xl border border-neutral-300 bg-white px-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {Object.entries(MATERIAL_LABEL).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <Field label="Merek" name="brand" maxLength={50} />
        <Field label="Nama warna" name="color" maxLength={50} />
        <Field
          label="Contoh warna"
          name="hex"
          type="color"
          defaultValue="#3b82f6"
          className="p-1.5"
        />
        <Field
          label="Stok (gram)"
          name="grams"
          type="number"
          min={1}
          max={100000}
          step="any"
          defaultValue={1000}
        />
        <Field
          label="Harga per 1.000 g (Rp)"
          name="price"
          type="number"
          min={1000}
          step={1}
        />
      </div>
    </FilamentDialog>
  );
}
