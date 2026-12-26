"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { PageHeader, Panel, pillPrimary } from "@/components/shared/ui";
import { cn } from "@/lib/utils";
import { OrderTable, type OrderListItem } from "./OrderTable";

const FILTERS: { label: string; statuses: string[] | null }[] = [
  { label: "Semua", statuses: null },
  {
    label: "Perlu dihitung",
    statuses: ["DRAFT", "PROCESSING", "NEEDS_REVISION"],
  },
  { label: "Menunggu persetujuan", statuses: ["AWAITING_APPROVAL"] },
  { label: "Menunggu pembayaran", statuses: ["AWAITING_PAYMENT"] },
  { label: "Produksi", statuses: ["CONFIRMED", "PRINTING"] },
  { label: "Siap diambil", statuses: ["READY"] },
  { label: "Selesai", statuses: ["COMPLETED"] },
  { label: "Dibatalkan", statuses: ["CANCELLED"] },
];

export function OrdersDashboard({
  items,
  notice,
}: {
  items: OrderListItem[];
  notice: string | null;
}) {
  const [filter, setFilter] = useState(FILTERS[0]);
  const [search, setSearch] = useState("");

  const query = search.trim().toLowerCase();
  const visible = items.filter(
    (item) =>
      (filter.statuses?.includes(item.status) ?? true) &&
      [item.title, item.order_code, item.customer_name].some((text) =>
        text.toLowerCase().includes(query)
      )
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pesanan"
        description={`${items.length} pesanan tercatat`}
      >
        <Link href="/orders/new" className={pillPrimary}>
          <Plus className="h-4 w-4" aria-hidden />
          Buat pesanan
        </Link>
      </PageHeader>
      {notice && (
        <p
          role="status"
          className="rounded-[20px] bg-amber-100 px-6 py-4 text-sm text-amber-900"
        >
          {notice}
        </p>
      )}
      <Panel>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label="Filter status"
          >
            {FILTERS.map((option) => {
              const count = items.filter(
                (item) => option.statuses?.includes(item.status) ?? true
              ).length;
              const active = option === filter;
              return (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(option)}
                  className={cn(
                    "h-9 rounded-full px-3.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-ink text-white"
                      : "text-neutral-600 hover:bg-neutral-100"
                  )}
                >
                  {option.label}{" "}
                  <span className="text-xs opacity-75">{count}</span>
                </button>
              );
            })}
          </div>
          <label className="flex h-10 w-full items-center gap-2 rounded-full bg-neutral-100 px-4 focus-within:ring-2 focus-within:ring-neutral-400 sm:w-60">
            <Search className="h-4 w-4 text-ink-soft" aria-hidden />
            <span className="sr-only">Cari pesanan</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari pesanan"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-soft"
            />
          </label>
        </div>
        <OrderTable items={visible} />
      </Panel>
    </div>
  );
}
