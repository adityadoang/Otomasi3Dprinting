import { Panel } from "@/components/shared/ui";
import type { QuoteExplanation } from "@/lib/quotations/compute-quote";
import { formatDuration, formatGrams } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import type { QuotationItem } from "./ApprovalGate";

const COST_ROWS: [keyof QuoteExplanation["estimate"], string][] = [
  ["filament", "Filamen"],
  ["electricity", "Listrik"],
  ["machine_depreciation", "Penyusutan mesin"],
  ["labor_post_processing", "Finishing"],
  ["failure_buffer", "Cadangan gagal cetak"],
  ["margin", "Margin"],
  ["rounding", "Pembulatan"],
];

export function PriceBreakdown({
  quotation,
  breakdown,
}: {
  quotation: QuotationItem;
  breakdown: QuoteExplanation | null;
}) {
  const discount = quotation.price_ceiling_idr - quotation.max_price_idr;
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
      ? COST_ROWS.filter(([key]) => breakdown.ceiling[key] > 0).map(
          ([key, label]): [string, string, string] => [
            key === "margin" ? `${label} ${quotation.margin_percent}%` : label,
            formatIdr(breakdown.estimate[key]),
            formatIdr(breakdown.ceiling[key]),
          ]
        )
      : []),
  ];

  return (
    <Panel className="overflow-x-auto">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-semibold">Harga maksimal untuk pembeli</h2>
          <p className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">
            {formatIdr(quotation.max_price_idr)}
          </p>
        </div>
        <p className="max-w-sm text-sm text-neutral-600">
          Harga akhir dihitung dari berat dan waktu cetak sebenarnya dan tidak
          bisa melewati batas ini. Kalau biayanya lebih, selisihnya kamu
          tanggung.
        </p>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs text-ink-soft [&>th]:py-2 [&>th]:text-right [&>th]:font-normal">
            <th className="text-left!">Rincian</th>
            <th>Hitungan agen</th>
            <th>Batas atas</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, estimate, ceiling], index) => (
            <tr
              key={label}
              className={index === 2 ? "border-t [&>td]:pt-3" : undefined}
            >
              <td className="py-1.5 text-neutral-600">{label}</td>
              <td className="py-1.5 text-right text-neutral-600">{estimate}</td>
              <td className="py-1.5 pl-4 text-right font-medium">{ceiling}</td>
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
            <td className="text-right">{formatIdr(quotation.max_price_idr)}</td>
          </tr>
        </tbody>
      </table>
      {!breakdown && (
        <p className="mt-4 text-xs text-ink-soft">
          Rincian biaya tidak ditampilkan karena harga filamen atau tarif sudah
          berubah sejak penawaran ini dibuat. Totalnya tetap berlaku.
        </p>
      )}
    </Panel>
  );
}
