"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  FormError,
  PageHeader,
  Panel,
  PanelTitle,
  pillPrimary,
} from "@/components/shared/ui";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/post-json";
import type { PostProcessingType, PricingSettings } from "@/lib/pricing/constants";
import { calculateCost, ratesFor } from "@/lib/pricing/cost-calculator";
import { withReserve } from "@/lib/pricing/price-reserve";
import { formatIdr } from "@/lib/utils/money";

type Key = keyof PricingSettings;
type Values = Record<Key, string>;

const EXAMPLE = {
  filament_grams_total: 100,
  print_minutes_total: 310,
  price_per_gram_idr: 185,
};

const PAIRS: { label: string; unit: string; normal: Key; ceiling: Key }[] = [
  {
    label: "Biaya mesin",
    unit: "Rp per jam",
    normal: "machine_depreciation_idr_per_hour",
    ceiling: "machine_ceiling_idr_per_hour",
  },
  {
    label: "Persiapan",
    unit: "Rp per pesanan",
    normal: "setup_fee_idr",
    ceiling: "setup_fee_ceiling_idr",
  },
  {
    label: "Cadangan gagal cetak",
    unit: "persen",
    normal: "failure_buffer_percent",
    ceiling: "failure_buffer_ceiling_percent",
  },
];

const SINGLES: { key: Key; label: string }[] = [
  { key: "default_margin_percent", label: "Margin (persen)" },
  { key: "minimum_order_idr", label: "Harga minimum per pesanan (Rp)" },
  { key: "price_reserve_percent", label: "Cadangan berat dan waktu (persen)" },
  { key: "price_rounding_idr", label: "Kelipatan pembulatan (Rp)" },
  { key: "post_processing_basic_sanding_idr", label: "Amplas (Rp)" },
  { key: "post_processing_painting_idr", label: "Cat (Rp)" },
  { key: "post_processing_assembly_idr", label: "Rakit (Rp)" },
];

function toValues(settings: PricingSettings): Values {
  return Object.fromEntries(
    Object.entries(settings).map(([key, value]) => [key, String(value)])
  ) as Values;
}

function toSettings(values: Values): PricingSettings {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      value.trim() === "" ? Number.NaN : Number(value),
    ])
  ) as PricingSettings;
}

function examplePrices(settings: PricingSettings) {
  if (
    Object.values(settings).some((value) => !Number.isFinite(value)) ||
    settings.price_rounding_idr < 1
  ) {
    return null;
  }
  const base = {
    price_per_gram_idr: EXAMPLE.price_per_gram_idr,
    post_processing: "NONE" as PostProcessingType,
    margin_percent: settings.default_margin_percent,
    settings,
  };
  const reserve = withReserve(EXAMPLE, settings.price_reserve_percent);
  return {
    normal: calculateCost({
      ...base,
      filament_grams_total: EXAMPLE.filament_grams_total,
      print_minutes_total: EXAMPLE.print_minutes_total,
    }).rounded_price_idr,
    ceiling: calculateCost({
      ...base,
      filament_grams_total: reserve.max_filament_grams,
      print_minutes_total: reserve.max_print_minutes,
      basis: "ceiling",
    }).rounded_price_idr,
  };
}

export function PricingSettingsForm({ initial }: { initial: PricingSettings }) {
  const router = useRouter();
  const [values, setValues] = useState(() => toValues(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const settings = toSettings(values);
  const example = examplePrices(settings);
  const electricityPerHour = ratesFor(settings, "normal").electricity_per_hour;

  function field(key: Key, label: string) {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={key}>{label}</Label>
        <Input
          id={key}
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          required
          disabled={busy}
          value={values[key]}
          onChange={(e) =>
            setValues((prev) => ({ ...prev, [key]: e.target.value }))
          }
        />
      </div>
    );
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await postJson("/api/pricing-settings", settings);
      toast.success("Pengaturan harga disimpan.");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <PageHeader
        title="Pengaturan harga"
        description="Harga tertinggi menentukan harga maksimal untuk pembeli. Harga normal dipakai menghitung harga akhir."
      >
        <button type="submit" disabled={busy} className={pillPrimary}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Simpan pengaturan
        </button>
      </PageHeader>
      <FormError message={error} />

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Panel>
          <PanelTitle>Harga normal dan tertinggi</PanelTitle>
          <div className="space-y-5">
            <div>
              <div className="grid gap-4 sm:grid-cols-2">
                {field(
                  "electricity_tariff_idr_per_kwh",
                  "Tarif listrik normal (Rp per kWh)"
                )}
                {field(
                  "electricity_ceiling_idr_per_hour",
                  "Listrik tertinggi (Rp per jam)"
                )}
              </div>
              {Number.isFinite(electricityPerHour) && (
                <p className="mt-1.5 text-xs text-ink-soft">
                  Tarif normal setara {formatIdr(Math.round(electricityPerHour))}{" "}
                  per jam untuk mesin 150 watt. Harga tertinggi memberi ruang
                  untuk pemanasan.
                </p>
              )}
            </div>
            {PAIRS.map(({ label, unit, normal, ceiling }) => (
              <div key={normal} className="grid gap-4 sm:grid-cols-2">
                {field(normal, `${label} normal (${unit})`)}
                {field(ceiling, `${label} tertinggi (${unit})`)}
              </div>
            ))}
          </div>
        </Panel>

        <Panel className="self-start">
          <PanelTitle>Contoh hasilnya</PanelTitle>
          <p className="text-sm text-neutral-600">
            Model 100 gram, 5 jam 10 menit, filamen Rp185 per gram
          </p>
          <dl className="mt-4 space-y-4">
            <div>
              <dt className="text-sm text-neutral-600">Harga maksimal</dt>
              <dd className="text-3xl font-semibold tabular-nums">
                {example ? formatIdr(example.ceiling) : "Belum lengkap"}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-neutral-600">Harga akhir normal</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {example ? formatIdr(example.normal) : "Belum lengkap"}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-ink-soft">
            Penawaran yang sudah dibuat tetap memakai harga maksimal lamanya.
          </p>
        </Panel>
      </div>

      <Panel>
        <PanelTitle>Margin, harga minimum, dan finishing</PanelTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SINGLES.map(({ key, label }) => (
            <div key={key}>{field(key, label)}</div>
          ))}
        </div>
      </Panel>
    </form>
  );
}
