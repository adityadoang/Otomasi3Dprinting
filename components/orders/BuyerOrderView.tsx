import Link from "next/link";
import { Check } from "lucide-react";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
import { CancelOrderButton } from "@/components/buyer/CancelOrderButton";
import { OrderSync } from "@/components/buyer/OrderSync";
import { BalanceCard, FirstPaymentCard } from "@/components/buyer/PaymentCard";
import { RefundCard } from "@/components/buyer/RefundCard";
import { LayerStack } from "@/components/shared/LayerStack";
import { Panel, pillPrimary, Row } from "@/components/shared/ui";
import { BUYER_CANCELLABLE_STATUSES } from "@/lib/orders/statuses";
import type { BuyerOrderDetail } from "@/lib/queries";
import { cn } from "@/lib/utils";
import {
  BUYER_STATUS_TEXT,
  FINISHING_LABEL,
  formatDuration,
  formatGrams,
  MATERIAL_LABEL,
  PAYMENT_LABEL,
} from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import { currentUnit } from "@/lib/utils/progress";
import {
  formatWibDate,
  formatWibDateTime,
  formatWibRelative,
  formatWibTime,
} from "@/lib/utils/time";
import { Model3DViewer } from "./Model3DViewer";

const SELF_UPDATING = [
  "PROCESSING",
  "AWAITING_APPROVAL",
  "CONFIRMED",
  "PRINTING",
];

type Step = {
  label: string;
  time: string | null;
  done: boolean;
  current?: boolean;
};

function timeline(order: BuyerOrderDetail): Step[] {
  if (order.status === "CANCELLED") {
    return [
      { label: "Pesanan dikirim", time: order.created_at, done: true },
      {
        label: order.reject_reason ? "Dibatalkan penjual" : "Kamu batalkan",
        time: null,
        done: true,
      },
      ...(order.refund
        ? [
            {
              label: "Kembalian dikirim",
              time: order.refund.sent_at,
              done: order.refund.status === "SENT",
            },
          ]
        : []),
    ];
  }
  const bill = order.bill;
  const steps: Step[] = [
    { label: "Pesanan dikirim", time: order.created_at, done: true },
    {
      label: "Disetujui penjual",
      time: bill?.approved_at ?? null,
      done: Boolean(bill),
    },
    ...(order.payments.length > 0
      ? order.payments.map((p) => ({
          label:
            p.kind === "FULL" ? "Lunas" : `${PAYMENT_LABEL[p.kind]} diterima`,
          time: p.paid_at,
          done: true,
        }))
      : [{ label: "Pembayaran", time: null, done: false }]),
    {
      label: order.status === "PRINTING" ? "Sedang dicetak" : "Mulai dicetak",
      current: order.status === "PRINTING",
      time: bill?.started_at ?? null,
      done: Boolean(bill?.started_at),
    },
    {
      label: "Siap diambil",
      current: order.status === "READY",
      time: bill?.finished_at ?? null,
      done: Boolean(bill?.finished_at),
    },
    {
      label: "Sudah diambil",
      time: order.completed_at,
      done: Boolean(order.completed_at),
    },
  ];
  if (order.refund) {
    steps.push({
      label: "Kembalian dikirim",
      time: order.refund.sent_at,
      done: order.refund.status === "SENT",
    });
  }
  return steps.sort(
    (a, b) =>
      Number(b.done) - Number(a.done) ||
      (a.done ? (a.time ?? "").localeCompare(b.time ?? "") : 0),
  );
}

function FinishCard({ order }: { order: BuyerOrderDetail }) {
  if (order.status === "PRINTING") {
    return (
      <Panel>
        <h2 className="font-semibold">Selesai paling lambat</h2>
        {order.finish_by ? (
          <>
            <p className="mt-1 text-4xl font-semibold tracking-tight">
              {formatWibTime(order.finish_by)} WIB
            </p>
            <p className="mt-1 text-sm text-neutral-600">
              {formatWibDate(order.finish_by)}
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-neutral-600">
            Menunggu perkiraan durasi dari penjual
          </p>
        )}
      </Panel>
    );
  }
  if (order.status === "CONFIRMED") {
    return (
      <Panel>
        <p className="text-sm text-neutral-600">Perkiraan selesai</p>
        <p className="mt-1 text-xl font-semibold">
          {order.finish_by
            ? `Paling lambat ${formatWibRelative(order.finish_by)} WIB`
            : "Sedang dijadwalkan penjual"}
        </p>
        {order.finish_by && order.finish_by > order.deadline && (
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            Antrean mesin lebih panjang dari tanggal yang kamu minta. Penjual
            akan menghubungimu.
          </p>
        )}
      </Panel>
    );
  }
  if (order.status === "AWAITING_PAYMENT" && order.finish_by) {
    return (
      <Panel>
        <p className="text-sm text-neutral-600">Perkiraan selesai</p>
        <p className="mt-1 text-xl font-semibold">
          Paling lambat {formatWibRelative(order.finish_by)} WIB
        </p>
        <p className="mt-2 text-sm text-neutral-600">
          Dihitung kalau kamu membayar sekarang. Waktu pastinya muncul setelah
          pembayaran masuk.
        </p>
      </Panel>
    );
  }
  return null;
}

function PaymentSummary({ order }: { order: BuyerOrderDetail }) {
  if (!order.bill || !["CONFIRMED", "PRINTING"].includes(order.status)) {
    return null;
  }
  const rest = order.bill.max_price_idr - order.paid_idr;
  return (
    <Panel>
      <h2 className="mb-3 font-semibold">Pembayaran</h2>
      <dl>
        <Row label="Harga maksimal">{formatIdr(order.bill.max_price_idr)}</Row>
        <Row label="Sudah dibayar">{formatIdr(order.paid_idr)}</Row>
        {rest > 0 && (
          <div className="mt-2 border-t pt-2">
            <Row label="Sisa paling banyak" strong>
              {formatIdr(rest)}
            </Row>
          </div>
        )}
      </dl>
      <p className="mt-3 text-xs text-ink-soft">
        {rest > 0
          ? "Dibayar setelah cetakan selesai, dihitung dari berat dan waktu sebenarnya"
          : "Kalau harga akhirnya turun, selisihnya dikembalikan setelah kamu setujui"}
      </p>
    </Panel>
  );
}

function PriceBasis({ order }: { order: BuyerOrderDetail }) {
  const bill = order.bill;
  if (!bill || order.status === "CANCELLED") {
    return null;
  }
  const finished =
    bill.final_price_idr !== null &&
    bill.final_filament_grams !== null &&
    bill.final_print_minutes !== null;
  if (!finished) {
    return (
      <Panel className="max-lg:order-1">
        <h2 className="mb-3 font-semibold">Dasar hitungan harga</h2>
        <dl>
          <Row label="Filamen yang dipakai, paling banyak">
            {formatGrams(bill.max_filament_grams)}
          </Row>
          <Row label="Waktu mesin, paling lama">
            {formatDuration(bill.max_print_minutes)}
          </Row>
          <Row label="Harga maksimal" strong>
            {formatIdr(bill.max_price_idr)}
          </Row>
        </dl>
        <p className="mt-3 border-t pt-3 text-sm text-neutral-600">
          Agen AI menghitung dari filemu dan menambahkan cadangan.{" "}
          {bill.approved_by} memeriksa dan menyetujuinya.
        </p>
      </Panel>
    );
  }
  const rows = [
    [
      "Filamen yang dipakai",
      formatGrams(bill.max_filament_grams),
      formatGrams(bill.final_filament_grams!),
    ],
    [
      "Waktu mesin",
      formatDuration(bill.max_print_minutes),
      formatDuration(bill.final_print_minutes!),
    ],
    ["Harga", formatIdr(bill.max_price_idr), formatIdr(bill.final_price_idr!)],
  ];
  return (
    <Panel className="overflow-x-auto max-lg:order-1">
      <h2 className="mb-3 font-semibold">
        {bill.final_price_idr! < bill.max_price_idr
          ? "Kenapa harganya turun"
          : "Harga akhir"}
      </h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs text-neutral-600">
            <th className="py-2 text-left font-normal">Hitungan</th>
            <th className="py-2 text-right font-normal">Batas maksimal</th>
            <th className="py-2 text-right font-normal">Sebenarnya</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map(([label, max, actual]) => (
            <tr key={label} className="last:border-t last:font-semibold">
              <td className="py-2">{label}</td>
              <td className="py-2 text-right text-neutral-600">{max}</td>
              <td className="py-2 text-right">{actual}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

export function BuyerOrderView({
  order,
  simulatedPayment,
}: {
  order: BuyerOrderDetail;
  simulatedPayment: boolean;
}) {
  const box = order.model?.geometry?.bounding_box_mm;
  // Warna pilihan agen baru ditampilkan setelah diperiksa penjual.
  const color = order.bill
    ? order.color_name
    : (order.color_request ?? order.color_name);
  const facts = [
    ["Bahan", `${MATERIAL_LABEL[order.material_code]} ${color}`],
    ["Jumlah", `${order.quantity} buah`],
    ["Finishing", FINISHING_LABEL[order.post_processing]],
    box
      ? [
          "Dimensi",
          `${[box.x, box.y, box.z].map((v) => Math.round(v)).join(" × ")} mm`,
        ]
      : ["Dibutuhkan", formatWibDateTime(order.deadline)],
  ];
  const finalPrice = order.bill?.final_price_idr ?? 0;

  return (
    <div className="space-y-6">
      {(order.has_open_payment || SELF_UPDATING.includes(order.status)) && (
        <OrderSync orderId={order.id} checkPayment={order.has_open_payment} />
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-neutral-600">
            <Link href="/orders" className="hover:underline">
              Pesanan saya
            </Link>{" "}
            / {order.order_code}
          </p>
          <h1 className="mt-1 text-2xl font-semibold break-all sm:text-3xl">
            {order.model?.name ?? "Model dibuat dari deskripsi"}
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            {BUYER_STATUS_TEXT[order.status]}
          </p>
        </div>
        <StatusBadge status={order.status} />
      </div>

      {/* Di ponsel kedua kolom dilebur supaya pembayaran tampil tepat setelah model. */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="min-w-0 max-lg:contents lg:space-y-4">
          <Panel className="p-2 sm:p-2">
            {order.progress !== null ? (
              <div className="flex flex-col gap-6 rounded-xl bg-neutral-100 p-6 sm:h-[28rem] sm:flex-row sm:items-end sm:p-8">
                <div className="h-64 min-w-0 flex-1 sm:h-full">
                  <LayerStack
                    percent={order.progress}
                    color={order.color_hex}
                    shape={order.shape}
                  />
                </div>
                <div className="sm:w-48">
                  <p
                    className={cn(
                      "font-semibold tracking-tight",
                      order.overdue ? "text-3xl" : "text-5xl sm:text-6xl"
                    )}
                  >
                    {order.overdue ? "Hampir selesai" : `${order.progress}%`}
                  </p>
                  <p className="mt-1 text-sm text-neutral-600">
                    {order.overdue
                      ? "Lewat dari perkiraan, menunggu penjual menutup cetakan"
                      : order.quantity > 1
                        ? `Buah ke-${currentUnit(order.progress, order.quantity)} dari ${order.quantity}`
                        : "Perkiraan kemajuan cetak"}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-soft">
                    Perkiraan dari waktu mulai, pukul{" "}
                    {formatWibTime(new Date())} WIB
                  </p>
                </div>
              </div>
            ) : (
              order.model && (
              <Model3DViewer
                url={order.model.url}
                format={
                  order.model.name.toLowerCase().endsWith(".obj")
                    ? "obj"
                    : "stl"
                }
                color={order.color_hex ?? undefined}
                heightClassName="h-72 sm:h-96"
              />
              )
            )}
            <dl className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-neutral-600">{label}</dt>
                  <dd className="mt-1 text-sm font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {order.notes && (
              <div className="px-4 pb-4">
                <p className="text-xs text-neutral-600">Catatanmu</p>
                <p className="mt-1 text-sm whitespace-pre-wrap">
                  {order.notes}
                </p>
              </div>
            )}
          </Panel>
          <PriceBasis order={order} />
        </div>

        <div className="min-w-0 max-lg:contents lg:space-y-4">
          {order.status === "CANCELLED" && order.reject_reason && (
            <Panel>
              <h2 className="font-semibold">Pesanan dibatalkan penjual</h2>
              <p className="mt-2 text-sm whitespace-pre-wrap text-neutral-700">
                {order.reject_reason}
              </p>
              <Link href="/orders/new" className={cn(pillPrimary, "mt-4 w-full")}>
                Buat pesanan baru
              </Link>
            </Panel>
          )}
          {order.bill &&
            order.color_request &&
            order.status !== "CANCELLED" && (
            <Panel>
              <h2 className="font-semibold">Warna terdekat dari stok</h2>
              <div className="mt-3 flex items-center gap-3">
                <span
                  className="h-10 w-10 shrink-0 rounded-full border border-black/15"
                  style={{ backgroundColor: order.color_hex ?? undefined }}
                  aria-hidden
                />
                <p className="text-sm text-neutral-700">
                  Kamu meminta {order.color_request}. Yang tersedia dan paling
                  mendekati adalah{" "}
                  <strong className="font-semibold">{order.color_name}</strong>.
                </p>
              </div>
              {order.status === "AWAITING_PAYMENT" && (
                <p className="mt-3 text-xs text-ink-soft">
                  Kalau warnanya tidak cocok, jangan bayar dulu dan hubungi
                  penjual.
                </p>
              )}
            </Panel>
          )}
          {order.status === "AWAITING_PAYMENT" && order.bill && (
            <FirstPaymentCard
              orderId={order.id}
              maxPrice={order.bill.max_price_idr}
              downPayment={order.bill.down_payment_idr}
              problem={order.payment_problem}
              simulated={simulatedPayment}
            />
          )}
          {order.balance_idr > 0 && (
            <BalanceCard
              orderId={order.id}
              balance={order.balance_idr}
              finalPrice={finalPrice}
              paid={order.paid_idr}
            />
          )}
          {order.refund && (
            <RefundCard
              orderId={order.id}
              refund={order.refund}
              finalPrice={finalPrice}
              paid={order.paid_idr}
              cancelled={order.status === "CANCELLED"}
            />
          )}
          <FinishCard order={order} />
          <PaymentSummary order={order} />
          <Panel className="max-lg:order-1">
            <h2 className="mb-4 font-semibold">Riwayat pesanan</h2>
            <ol className="space-y-4">
              {timeline(order).map((step) => (
                <li
                  key={step.label}
                  className="flex items-center gap-3 text-sm"
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                      step.current
                        ? "bg-blue-100"
                        : step.done
                          ? "bg-ink text-white"
                          : "bg-neutral-200",
                    )}
                  >
                    {step.done && !step.current ? (
                      <Check className="h-3.5 w-3.5" aria-hidden />
                    ) : (
                      <span
                        className={cn(
                          "h-2 w-2 rounded-full",
                          step.current ? "bg-blue-700" : "bg-neutral-400",
                        )}
                      />
                    )}
                  </span>
                  <span
                    className={step.done ? "font-medium" : "text-neutral-600"}
                  >
                    {step.label}
                    {!step.done && <span className="sr-only">, belum</span>}
                  </span>
                  {step.time && (
                    <span className="ml-auto inline-block shrink-0 text-right text-xs text-neutral-600 first-letter:uppercase">
                      {formatWibRelative(step.time)}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </Panel>
          {BUYER_CANCELLABLE_STATUSES.includes(order.status) && (
            <CancelOrderButton orderId={order.id} />
          )}
        </div>
      </div>
    </div>
  );
}
