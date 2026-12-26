import Link from "next/link";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
import { LayerStack } from "@/components/shared/LayerStack";
import {
  Fact,
  PageHeader,
  Panel,
  pillOutline,
  pillPrimary,
} from "@/components/shared/ui";
import type { BuyerOrderCard } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { BUYER_STATUS_TEXT, MATERIAL_LABEL } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import { formatWibRelative } from "@/lib/utils/time";

const FILTERS: {
  key: string;
  label: string;
  match: (order: BuyerOrderCard) => boolean;
}[] = [
  { key: "semua", label: "Semua", match: () => true },
  {
    key: "berjalan",
    label: "Berjalan",
    match: (order) => !["COMPLETED", "CANCELLED"].includes(order.status),
  },
  {
    key: "tindakan",
    label: "Perlu tindakan",
    match: (order) => order.action !== null,
  },
];

function headline(order: BuyerOrderCard): [title: string, text: string] {
  if (order.refund_idr) {
    return [
      `Ada kembalian ${formatIdr(order.refund_idr)}`,
      order.status === "CANCELLED"
        ? "Pesanannya dibatalkan. Isi rekeningmu supaya uangnya dikirim."
        : "Harga akhirnya lebih murah dari yang kamu bayar. Konfirmasi dulu supaya uangnya dikirim.",
    ];
  }
  if (order.balance_idr) {
    return [
      `Sisa ${formatIdr(order.balance_idr)}`,
      "Cetakan sudah selesai. Bayar sisanya sebelum diambil.",
    ];
  }
  if (order.status === "AWAITING_PAYMENT" && order.price_idr !== null) {
    return [
      `Paling mahal ${formatIdr(order.price_idr)}`,
      "Bayar DP 50% atau lunas supaya pesananmu masuk antrean cetak.",
    ];
  }
  return [
    order.price_idr === null
      ? "Harga belum ada"
      : formatIdr(order.price_idr),
    BUYER_STATUS_TEXT[order.status],
  ];
}

function OrderHeading({ order }: { order: BuyerOrderCard }) {
  return (
    <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs text-ink-soft">{order.order_code}</p>
        <h2 className="font-semibold break-all">
          {order.model_name ?? "Model dari deskripsi"}
        </h2>
      </div>
      <StatusBadge status={order.status} />
    </div>
  );
}

function PrintingCard({ order }: { order: BuyerOrderCard }) {
  const percent = order.progress ?? 0;
  return (
    <Panel className="flex flex-col gap-6">
      <OrderHeading order={order} />
      <div className="flex flex-col gap-6 rounded-xl bg-neutral-100 p-6 sm:flex-row sm:items-end">
        <div className="h-64 min-w-0 flex-1">
          <LayerStack
            percent={percent}
            color={order.color_hex}
            shape={order.shape}
          />
        </div>
        <div className="sm:w-40">
          <p
            className={cn(
              "font-semibold tracking-tight",
              order.overdue ? "text-3xl" : "text-5xl"
            )}
          >
            {order.overdue ? "Hampir selesai" : `${percent}%`}
          </p>
          <p className="mt-1 text-sm text-neutral-600">
            {order.overdue
              ? "Lewat dari perkiraan, menunggu penjual menutup cetakan"
              : "Perkiraan kemajuan cetak"}
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Fact label="Selesai paling lambat">
          <span className="inline-block first-letter:uppercase">
            {order.finish_by
              ? formatWibRelative(order.finish_by)
              : "Dijadwalkan"}
          </span>
        </Fact>
        <Fact label="Harga maksimal">
          {order.price_idr === null ? "Belum ada" : formatIdr(order.price_idr)}
        </Fact>
        <Fact label="Bahan">
          {MATERIAL_LABEL[order.material_code]} {order.color_name},{" "}
          {order.quantity} buah
        </Fact>
      </dl>
      <Link href={`/orders/${order.id}`} className={cn(pillOutline, "w-full")}>
        Lihat detail
        <span className="sr-only"> {order.order_code}</span>
      </Link>
    </Panel>
  );
}

function OrderCard({ order }: { order: BuyerOrderCard }) {
  const [title, text] = headline(order);
  const finished = ["READY", "COMPLETED"].includes(order.status);
  return (
    <Panel className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <div className="h-[72px] w-[72px] shrink-0 rounded-xl bg-neutral-100 p-3">
          <LayerStack
            percent={finished ? 100 : 0}
            color={order.color_hex}
            shape={order.shape}
          />
        </div>
        <OrderHeading order={order} />
      </div>
      <div className="flex-1">
        <p className="text-xl font-semibold tracking-tight">{title}</p>
        <p className="mt-1 text-sm text-neutral-600">{text}</p>
        {order.finish_by && (
          <p className="mt-1 text-sm">
            Selesai paling lambat {formatWibRelative(order.finish_by)}
          </p>
        )}
      </div>
      <Link
        href={`/orders/${order.id}`}
        className={cn(order.action ? pillPrimary : pillOutline, "w-full")}
      >
        {order.action ?? "Lihat detail"}
        <span className="sr-only"> {order.order_code}</span>
      </Link>
    </Panel>
  );
}

export function BuyerOrderList({
  orders,
  filter,
  notice,
}: {
  orders: BuyerOrderCard[];
  filter: string;
  notice: string | null;
}) {
  const active = FILTERS.find((option) => option.key === filter) ?? FILTERS[0];
  const visible = orders.filter(active.match);
  const printing = visible.filter((order) => order.progress !== null);
  const others = visible.filter((order) => order.progress === null);
  const split = printing.length > 0 && others.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Pesanan saya">
        {orders.length > 0 && (
          <nav aria-label="Saring pesanan" className="flex flex-wrap gap-2">
            {FILTERS.map((option) => (
              <Link
                key={option.key}
                href={
                  option.key === "semua"
                    ? "/orders"
                    : `/orders?tampil=${option.key}`
                }
                aria-current={option === active ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors",
                  option === active
                    ? "bg-ink text-white"
                    : "bg-white text-neutral-600 hover:text-ink"
                )}
              >
                {option.label}
                <span className="text-xs">
                  {orders.filter(option.match).length}
                </span>
              </Link>
            ))}
          </nav>
        )}
      </PageHeader>
      {notice && (
        <p
          role="status"
          className="rounded-[20px] bg-amber-100 px-6 py-4 text-sm text-amber-900"
        >
          {notice}
        </p>
      )}
      {orders.length === 0 ? (
        <Panel className="py-16 text-center sm:py-16">
          <p className="text-xl font-semibold">Belum ada pesanan</p>
          <p className="mx-auto mt-2 mb-6 max-w-sm text-sm text-neutral-600">
            Unggah file 3D, lalu kamu melihat harga maksimalnya sebelum
            membayar.
          </p>
          <Link href="/orders/new" className={pillPrimary}>
            Pesan cetakan
          </Link>
        </Panel>
      ) : visible.length === 0 ? (
        <Panel className="text-sm text-neutral-600">
          Tidak ada pesanan di sini.
        </Panel>
      ) : (
        <div
          className={cn(
            "grid items-start gap-4",
            split && "lg:grid-cols-[3fr_2fr]"
          )}
        >
          {printing.length > 0 && (
            <div className="space-y-4">
              {printing.map((order) => (
                <PrintingCard key={order.id} order={order} />
              ))}
            </div>
          )}
          {others.length > 0 && (
            <div className={cn("grid gap-4", !split && "md:grid-cols-2")}>
              {others.map((order) => (
                <OrderCard key={order.id} order={order} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
