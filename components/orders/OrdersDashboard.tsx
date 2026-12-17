"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Plus, RefreshCw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { OrderTable, type OrderListItem } from "./OrderTable";

const STATUS_TABS = [
  { value: "ALL", label: "Semua" },
  { value: "DRAFT", label: "Draf" },
  { value: "PROCESSING", label: "Diproses" },
  { value: "AWAITING_APPROVAL", label: "Menunggu Persetujuan" },
  { value: "CONFIRMED", label: "Dikonfirmasi" },
  { value: "COMPLETED", label: "Selesai" },
  { value: "NEEDS_REVISION", label: "Perlu Revisi" },
] as const;

export function OrdersDashboard({
  initialItems,
}: {
  initialItems: OrderListItem[];
}) {
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [items, setItems] = useState<OrderListItem[]>(initialItems);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function fetchOrders(status: string) {
    setLoading(true);
    setErrorMsg(null);
    try {
      const query =
        status === "ALL" ? "" : `?status=${encodeURIComponent(status)}`;
      const res = await fetch(`/api/orders${query}`, { cache: "no-store" });
      const data = (await res.json()) as {
        items?: OrderListItem[];
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message ?? "Gagal memuat daftar pesanan.");
      }
      setItems(data.items ?? []);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat daftar pesanan."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (selectedStatus === "ALL") {
      setItems(initialItems);
      return;
    }
    void fetchOrders(selectedStatus);
  }, [selectedStatus, initialItems]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Daftar Pesanan 3D Printing
          </h1>
          <p className="text-sm text-muted-foreground">
            Pantau pesanan masuk, jalankan agen pra-produksi, dan tinjau quotation pada checkpoint Human-in-the-Loop.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchOrders(selectedStatus)}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", loading && "animate-spin")}
            />
            <span>Muat Ulang</span>
          </Button>
          <Link
            href="/orders/new"
            className={cn(buttonVariants({ size: "sm" }), "gap-1.5")}
          >
            <Plus className="h-4 w-4" />
            <span>Buat Pesanan</span>
          </Link>
        </div>
      </div>

      <Tabs
        value={selectedStatus}
        onValueChange={(val) => {
          if (typeof val === "string") {
            setSelectedStatus(val);
          }
        }}
      >
        <TabsList className="flex h-auto flex-wrap justify-start gap-1 bg-slate-200/70 p-1">
          {STATUS_TABS.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {errorMsg && (
        <div
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          role="alert"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-lg border bg-white p-12 text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          <span>Memuat pesanan...</span>
        </div>
      ) : (
        <OrderTable items={items} />
      )}
    </div>
  );
}
