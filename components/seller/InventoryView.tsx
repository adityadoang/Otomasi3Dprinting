"use client";

import { useState } from "react";
import { Plus, TriangleAlert } from "lucide-react";
import { Spool } from "@/components/shared/Spool";
import {
  PageHeader,
  Panel,
  PanelTitle,
  pillOutline,
  pillPrimary,
} from "@/components/shared/ui";
import type { listFilaments } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { MATERIAL_LABEL } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import { AddFilamentDialog, RestockDialog } from "./FilamentDialogs";

export type FilamentItem = Awaited<ReturnType<typeof listFilaments>>[number];

const grams = (value: number) => `${Math.round(value).toLocaleString("id-ID")} g`;
const nameOf = (item: FilamentItem) =>
  `${MATERIAL_LABEL[item.material_code]} ${item.color_name}`;

function StockStatus({ item, limit }: { item: FilamentItem; limit: number }) {
  const [label, tone] =
    item.available_grams < 1
      ? ["Stok habis", "bg-red-100 text-red-700"]
      : item.available_grams < limit
        ? ["Stok menipis", "bg-amber-100 text-amber-900"]
        : ["Stok cukup", "bg-green-100 text-green-800"];
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-lg px-2 text-xs font-medium whitespace-nowrap",
        tone
      )}
    >
      {label}
    </span>
  );
}

export function InventoryView({
  items,
  limit,
}: {
  items: FilamentItem[];
  limit: number;
}) {
  const [adding, setAdding] = useState(false);
  const [restocking, setRestocking] = useState<FilamentItem | null>(null);

  const low = items
    .filter((item) => item.available_grams < limit)
    .sort((a, b) => a.available_grams - b.available_grams);
  const fullest = Math.max(1, ...items.map((item) => item.stock_grams));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stok filamen"
        description="Agen memeriksa stok ini sebelum menyusun setiap penawaran"
      >
        <button
          type="button"
          onClick={() => setAdding(true)}
          className={pillPrimary}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Tambah filamen
        </button>
      </PageHeader>

      <div className="space-y-4">
        {low[0] && (
          <div className="flex flex-wrap items-center gap-4 rounded-[20px] bg-amber-100 p-4 text-sm text-amber-900 sm:pl-6">
            <TriangleAlert
              className="h-5 w-5 shrink-0"
              strokeWidth={1.5}
              aria-hidden
            />
            <div className="min-w-0 flex-1 basis-64">
              <p className="font-semibold">
                {nameOf(low[0])} tinggal {grams(low[0].available_grams)}
                {low.length > 1 &&
                  `, ${low.length - 1} filamen lain juga menipis`}
              </p>
              <p>
                Di bawah batas isi ulang {grams(limit)}. Agen tetap menerima
                pesanan selama kebutuhannya tidak melebihi sisa ini.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRestocking(low[0])}
              className={cn(pillOutline, "border-transparent")}
            >
              Catat pembelian
            </button>
          </div>
        )}

        <Panel>
          <PanelTitle aside="Sudah dikurangi filamen untuk pesanan yang dibayar">
            Siap dipakai
          </PanelTitle>
          <ul className="flex overflow-x-auto pb-1">
            {items.map((item) => (
              <li key={item.id} className="min-w-28 flex-1 text-center">
                <div className="flex h-32 items-end justify-center border-b-4 border-ink pb-1">
                  <Spool
                    material={item.material_code}
                    colorName={item.color_name}
                    colorHex={item.color_hex}
                    size={108}
                  />
                </div>
                <p
                  className={cn(
                    "mt-4 text-lg font-semibold",
                    item.available_grams < limit && "text-amber-800"
                  )}
                >
                  {grams(item.available_grams)}
                </p>
                <p className="mt-0.5 text-xs text-neutral-600">
                  {nameOf(item)}
                </p>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel>
          <PanelTitle
            aside={
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-neutral-300" aria-hidden />
                Dipesan untuk cetakan yang sudah dibayar
              </span>
            }
          >
            Rincian stok
          </PanelTitle>
          <ul className="xl:hidden">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center gap-3 border-t py-3 text-sm first:border-t-0"
              >
                <Spool
                  material={item.material_code}
                  colorName={item.color_name}
                  colorHex={item.color_hex}
                  size={40}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{nameOf(item)}</p>
                  <p className="text-xs text-ink-soft">
                    {grams(item.available_grams)} siap dipakai
                    {item.reserved_grams > 0 &&
                      `, ${grams(item.reserved_grams)} dipesan`}
                  </p>
                  <div className="mt-1.5">
                    <StockStatus item={item} limit={limit} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRestocking(item)}
                  className={cn(pillOutline, "px-4")}
                >
                  Catat
                  <span className="sr-only"> pembelian {nameOf(item)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="relative -mx-5 overflow-x-auto px-5 max-xl:hidden sm:-mx-6 sm:px-6">
            <table className="w-full min-w-[60rem] text-sm">
              <thead>
                <tr className="text-xs text-ink-soft [&>th]:py-2 [&>th]:pr-6 [&>th]:text-right [&>th]:font-normal">
                  <th className="text-left!">Filamen</th>
                  <th>Harga per gram</th>
                  <th>Dipesan</th>
                  <th>Siap dipakai</th>
                  <th className="w-64 text-left!">Isi gudang</th>
                  <th className="text-left!">Status</th>
                  <th>
                    <span className="sr-only">Tindakan</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-t [&>td]:py-2.5 [&>td]:pr-6"
                  >
                    <td>
                      <span className="flex items-center gap-3">
                        <Spool
                          material={item.material_code}
                          colorName={item.color_name}
                          colorHex={item.color_hex}
                          size={40}
                        />
                        <span>
                          <span className="block font-medium">
                            {nameOf(item)}
                          </span>
                          <span className="block text-xs text-ink-soft">
                            {item.brand}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="text-right text-neutral-600">
                      {formatIdr(
                        item.price_per_spool_idr / item.spool_weight_grams
                      )}
                    </td>
                    <td className="text-right text-neutral-600">
                      {grams(item.reserved_grams)}
                    </td>
                    <td className="text-right font-semibold">
                      {grams(item.available_grams)}
                    </td>
                    <td>
                      <span className="flex h-3 gap-0.5" aria-hidden>
                        {item.reserved_grams > 0 && (
                          <span
                            className="min-w-1 rounded bg-neutral-300"
                            style={{
                              width: `${(item.reserved_grams / fullest) * 100}%`,
                            }}
                          />
                        )}
                        <span
                          className="rounded border border-black/15"
                          style={{
                            width: `${(item.available_grams / fullest) * 100}%`,
                            backgroundColor: item.color_hex,
                          }}
                        />
                      </span>
                    </td>
                    <td>
                      <StockStatus item={item} limit={limit} />
                    </td>
                    <td className="pr-0! text-right">
                      <button
                        type="button"
                        onClick={() => setRestocking(item)}
                        className="h-9 rounded-full px-3 text-sm font-medium whitespace-nowrap underline-offset-4 hover:underline"
                      >
                        Catat pembelian
                        <span className="sr-only"> {nameOf(item)}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <AddFilamentDialog open={adding} onClose={() => setAdding(false)} />
      {restocking && (
        <RestockDialog
          key={restocking.id}
          item={restocking}
          name={nameOf(restocking)}
          onClose={() => setRestocking(null)}
        />
      )}
    </div>
  );
}
