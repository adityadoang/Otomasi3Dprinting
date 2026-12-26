"use client";

import { useState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import {
  FormError,
  Panel,
  pillOutline,
  pillPrimary,
} from "@/components/shared/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { QuoteExplanation } from "@/lib/quotations/compute-quote";
import {
  summarizePriceComponents,
  type PriceComponents,
} from "@/lib/quotations/price-components";
import { formatDuration, formatGrams } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import type { QuotationItem } from "./ApprovalGate";

const EDITABLE_COMPONENTS: { key: keyof PriceComponents; label: string }[] = [
  { key: "filament", label: "Filamen" },
  { key: "electricity", label: "Listrik" },
  { key: "machine_depreciation", label: "Biaya mesin" },
  { key: "setup", label: "Persiapan operator" },
  { key: "labor_post_processing", label: "Finishing" },
  { key: "failure_buffer", label: "Cadangan gagal cetak" },
  { key: "margin", label: "Margin" },
];

const COST_ROWS: [keyof QuoteExplanation["estimate"], string][] = [
  ...EDITABLE_COMPONENTS.map(
    ({ key, label }): [keyof QuoteExplanation["estimate"], string] => [
      key,
      label,
    ]
  ),
  ["rounding", "Pembulatan atau harga minimum"],
];

function initialComponents(
  breakdown: QuoteExplanation | null
): Record<keyof PriceComponents, string> {
  const c = breakdown?.ceiling;
  return {
    filament: String(c?.filament ?? 0),
    electricity: String(c?.electricity ?? 0),
    machine_depreciation: String(c?.machine_depreciation ?? 0),
    setup: String(c?.setup ?? 0),
    labor_post_processing: String(c?.labor_post_processing ?? 0),
    failure_buffer: String(c?.failure_buffer ?? 0),
    // Pembulatan ikut margin supaya totalnya sama sebelum ada yang diubah.
    margin: String((c?.margin ?? 0) + (c?.rounding ?? 0)),
  };
}

export function PriceBreakdown({
  quotation,
  breakdown,
  onUpdated,
}: {
  quotation: QuotationItem;
  breakdown: QuoteExplanation | null;
  onUpdated?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Record<keyof PriceComponents, string>>(
    () => initialComponents(breakdown)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canEdit = quotation.status === "PENDING_APPROVAL";
  const discount =
    (breakdown?.ceiling.total ?? quotation.price_ceiling_idr) -
    quotation.max_price_idr;
  const rows: [string, string, string][] = [
    [
      "Berat filamen",
      formatGrams(quotation.filament_grams_total),
      formatGrams(quotation.max_filament_grams),
    ],
    [
      "Waktu cetak",
      formatDuration(quotation.print_minutes_total),
      formatDuration(quotation.max_print_minutes),
    ],
    ...(breakdown
      ? COST_ROWS.filter(
          ([key]) =>
            key !== "rounding" ||
            breakdown.ceiling.rounding > 0 ||
            breakdown.estimate.rounding > 0
        ).map(([key, label]): [string, string, string] => [
          key === "margin" ? `${label} ${quotation.margin_percent}%` : label,
          formatIdr(breakdown.estimate[key]),
          formatIdr(breakdown.ceiling[key]),
        ])
      : []),
  ];

  function openEditor() {
    setValues(initialComponents(breakdown));
    setError(null);
    setEditing(true);
  }

  const draftComponents: PriceComponents = {
    filament: Math.max(0, Math.round(Number(values.filament) || 0)),
    electricity: Math.max(0, Math.round(Number(values.electricity) || 0)),
    machine_depreciation: Math.max(
      0,
      Math.round(Number(values.machine_depreciation) || 0)
    ),
    setup: Math.max(0, Math.round(Number(values.setup) || 0)),
    labor_post_processing: Math.max(
      0,
      Math.round(Number(values.labor_post_processing) || 0)
    ),
    failure_buffer: Math.max(
      0,
      Math.round(Number(values.failure_buffer) || 0)
    ),
    margin: Math.max(0, Math.round(Number(values.margin) || 0)),
  };
  const draftSummary = summarizePriceComponents(draftComponents);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = {} as PriceComponents;
    for (const { key, label } of EDITABLE_COMPONENTS) {
      const n = Number(values[key]);
      if (!Number.isInteger(n) || n < 0) {
        setError(`${label} harus berupa bilangan bulat minimal Rp0.`);
        return;
      }
      parsed[key] = n;
    }

    const summary = summarizePriceComponents(parsed);
    if (summary.total < 1000) {
      setError("Total komponen harga minimal Rp1.000.");
      return;
    }
    if (summary.total > quotation.price_ceiling_idr) {
      setError(
        `Total komponen paling tinggi ${formatIdr(quotation.price_ceiling_idr)}, sesuai hitungan agen.`
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/quotations/${quotation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ price_components: parsed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(
          data.error?.message ?? "Gagal menyimpan komponen harga."
        );
      }
      toast.success("Komponen harga pesanan diperbarui.");
      setEditing(false);
      onUpdated?.();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal menyimpan komponen harga.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel className="overflow-x-auto">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Harga maksimal untuk pembeli</h2>
            {quotation.has_custom_components && (
              <span className="inline-flex h-5 items-center rounded-md bg-neutral-200 px-2 text-[11px] font-medium text-neutral-700">
                Komponen diubah penjual
              </span>
            )}
          </div>
          <p className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">
            {formatIdr(quotation.max_price_idr)}
          </p>
        </div>
        <div className="flex flex-col items-start gap-3">
          <p className="max-w-sm text-sm text-neutral-600">
            Dihitung dari harga tertinggi dan terkunci, jadi hanya bisa
            diturunkan. Harga akhir memakai harga normal dan pemakaian
            sebenarnya.
          </p>
          {canEdit && !editing && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={openEditor}
              className="gap-1.5 rounded-full"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
              Turunkan komponen harga
            </Button>
          )}
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl bg-neutral-100 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              Turunkan komponen harga pesanan ini (Rp)
            </p>
            <p className="text-xs text-neutral-600">
              Totalnya paling tinggi {formatIdr(quotation.price_ceiling_idr)}
            </p>
          </div>
          <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {EDITABLE_COMPONENTS.map(({ key, label }) => (
              <div key={key} className="space-y-1.5">
                <Label htmlFor={`comp-${key}`}>{label} (Rp)</Label>
                <Input
                  id={`comp-${key}`}
                  type="number"
                  min={0}
                  step={100}
                  required
                  disabled={saving}
                  value={values[key]}
                  onChange={(e) =>
                    setValues((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  className="bg-white"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 pt-3 text-sm">
            <div>
              <span className="text-neutral-600">Subtotal HPP: </span>
              <strong className="tabular-nums">
                {formatIdr(draftSummary.hpp_idr)}
              </strong>
            </div>
            <div>
              <span className="text-neutral-600">Total harga maksimal: </span>
              <strong className="text-base tabular-nums">
                {formatIdr(draftSummary.total)}
              </strong>
            </div>
          </div>

          <FormError message={error} />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditing(false)}
              className={pillOutline}
            >
              Batal
            </button>
            <button type="submit" disabled={saving} className={pillPrimary}>
              {saving && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              )}
              {saving ? "Menyimpan..." : "Simpan komponen harga"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-ink-soft [&>th]:py-2 [&>th]:text-right [&>th]:font-normal">
                <th className="text-left!">Rincian</th>
                <th>Harga normal</th>
                <th>Harga tertinggi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, estimate, ceiling], index) => (
                <tr
                  key={label}
                  className={index === 2 ? "border-t [&>td]:pt-3" : undefined}
                >
                  <td className="py-1.5 text-neutral-600">{label}</td>
                  <td className="py-1.5 text-right text-neutral-600">
                    {estimate}
                  </td>
                  <td className="py-1.5 pl-4 text-right font-medium">
                    {ceiling}
                  </td>
                </tr>
              ))}
              {discount > 0 && (
                <tr>
                  <td className="py-1.5 text-neutral-600">Kamu turunkan</td>
                  <td />
                  <td className="py-1.5 text-right font-medium">
                    −{formatIdr(discount)}
                  </td>
                </tr>
              )}
              <tr className="border-t font-semibold [&>td]:pt-3">
                <td>Total</td>
                <td className="text-right font-normal text-neutral-600">
                  {formatIdr(quotation.rounded_price_idr)}
                </td>
                <td className="text-right">
                  {formatIdr(quotation.max_price_idr)}
                </td>
              </tr>
            </tbody>
          </table>
          {!breakdown && (
            <p className="mt-4 text-xs text-ink-soft">
              Rincian biaya tidak ditampilkan karena harga filamen atau tarif
              sudah berubah sejak penawaran ini dibuat. Totalnya tetap berlaku.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
