"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import {
  FormError,
  Panel,
  PanelTitle,
  pillOutline,
  pillPrimary,
} from "@/components/shared/ui";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_PRICING_SETTINGS,
  type PricingSettings,
} from "@/lib/pricing/constants";

type FieldMeta = {
  key: keyof PricingSettings;
  label: string;
  hint: string;
  step?: string;
  min?: number;
  max?: number;
};

const OPERATIONAL_FIELDS: FieldMeta[] = [
  {
    key: "electricity_tariff_idr_per_kwh",
    label: "Tarif listrik (Rp / kWh)",
    hint: "Dipakai bersama daya printer (watt) dan lama cetak.",
    step: "0.01",
    min: 0,
    max: 100_000,
  },
  {
    key: "machine_depreciation_idr_per_hour",
    label: "Penyusutan mesin (Rp / jam)",
    hint: "Biaya pemakaian dan perawatan mesin per jam cetak.",
    step: "100",
    min: 0,
    max: 1_000_000,
  },
  {
    key: "failure_buffer_percent",
    label: "Cadangan gagal cetak (%)",
    hint: "Ditambahkan ke subtotal biaya untuk menutup risiko cetak ulang.",
    step: "0.1",
    min: 0,
    max: 100,
  },
  {
    key: "default_margin_percent",
    label: "Margin keuntungan (%)",
    hint: "Persentase margin di atas HPP untuk menghitung harga jual.",
    step: "0.1",
    min: 0,
    max: 500,
  },
  {
    key: "price_reserve_percent",
    label: "Cadangan harga maksimal (%)",
    hint: "Tambahan batas atas gramasi dan waktu cetak untuk melindungi estimasi.",
    step: "0.1",
    min: 0,
    max: 100,
  },
  {
    key: "price_rounding_idr",
    label: "Kelipatan pembulatan harga (Rp)",
    hint: "Harga jual dibulatkan ke atas ke kelipatan ini (mis. 500).",
    step: "100",
    min: 1,
    max: 100_000,
  },
];

const FINISHING_FIELDS: FieldMeta[] = [
  {
    key: "post_processing_basic_sanding_idr",
    label: "Biaya amplas (Rp)",
    hint: "Tambahan tenaga kerja untuk pilihan finishing Amplas.",
    step: "500",
    min: 0,
    max: 10_000_000,
  },
  {
    key: "post_processing_painting_idr",
    label: "Biaya cat (Rp)",
    hint: "Tambahan tenaga kerja untuk pilihan finishing Cat.",
    step: "500",
    min: 0,
    max: 10_000_000,
  },
  {
    key: "post_processing_assembly_idr",
    label: "Biaya rakit (Rp)",
    hint: "Tambahan tenaga kerja untuk pilihan finishing Rakit.",
    step: "500",
    min: 0,
    max: 10_000_000,
  },
];

function toFormValues(settings: PricingSettings): Record<keyof PricingSettings, string> {
  return {
    electricity_tariff_idr_per_kwh: String(settings.electricity_tariff_idr_per_kwh),
    machine_depreciation_idr_per_hour: String(settings.machine_depreciation_idr_per_hour),
    failure_buffer_percent: String(settings.failure_buffer_percent),
    price_rounding_idr: String(settings.price_rounding_idr),
    default_margin_percent: String(settings.default_margin_percent),
    price_reserve_percent: String(settings.price_reserve_percent),
    post_processing_basic_sanding_idr: String(settings.post_processing_basic_sanding_idr),
    post_processing_painting_idr: String(settings.post_processing_painting_idr),
    post_processing_assembly_idr: String(settings.post_processing_assembly_idr),
  };
}

export function PricingSettingsForm({
  initialSettings,
}: {
  initialSettings: PricingSettings;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<keyof PricingSettings, string>>(() =>
    toFormValues(initialSettings)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateField(key: keyof PricingSettings, next: string) {
    setValues((prev) => ({ ...prev, [key]: next }));
  }

  function resetDefaults() {
    setValues(toFormValues(DEFAULT_PRICING_SETTINGS));
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const payload = {} as PricingSettings;
    for (const key of Object.keys(DEFAULT_PRICING_SETTINGS) as (keyof PricingSettings)[]) {
      const parsed = Number(values[key]);
      if (!Number.isFinite(parsed)) {
        setError("Pastikan semua variabel harga diisi angka yang valid.");
        return;
      }
      payload[key] = parsed;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/settings/pricing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as PricingSettings & {
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message ?? "Gagal menyimpan pengaturan harga.");
      }
      setValues(toFormValues(data));
      toast.success("Bobot dan variabel harga berhasil disimpan.");
      router.refresh();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan pengaturan harga.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  function renderField(field: FieldMeta) {
    return (
      <div key={field.key} className="space-y-1.5">
        <Label htmlFor={`pricing-${field.key}`}>{field.label}</Label>
        <Input
          id={`pricing-${field.key}`}
          type="number"
          step={field.step ?? "any"}
          min={field.min}
          max={field.max}
          required
          disabled={saving}
          value={values[field.key]}
          onChange={(e) => updateField(field.key, e.target.value)}
        />
        <p className="text-xs text-ink-soft">{field.hint}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelTitle>Biaya operasional &amp; margin</PanelTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            {OPERATIONAL_FIELDS.map(renderField)}
          </div>
        </Panel>

        <Panel>
          <PanelTitle>Biaya finishing</PanelTitle>
          <div className="space-y-4">{FINISHING_FIELDS.map(renderField)}</div>
          <p className="mt-5 rounded-xl bg-neutral-100 p-4 text-xs text-neutral-600">
            Perubahan berlaku untuk perhitungan agen AI dan penawaran baru
            berikutnya. Penawaran yang sudah disetujui tetap memakai angka saat
            dibuat agar rinciannya konsisten.
          </p>
        </Panel>
      </div>

      <FormError message={error} />

      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={resetDefaults}
          disabled={saving}
          className={pillOutline}
        >
          <RotateCcw className="h-4 w-4" aria-hidden />
          Kembalikan bawaan
        </button>
        <button type="submit" disabled={saving} className={pillPrimary}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {saving ? "Menyimpan..." : "Simpan pengaturan harga"}
        </button>
      </div>
    </form>
  );
}
