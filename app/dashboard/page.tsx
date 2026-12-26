import type { Metadata } from "next";
import Link from "next/link";
import { OrderTable } from "@/components/orders/OrderTable";
import { LayerStack } from "@/components/shared/LayerStack";
import {
  PageHeader,
  Panel,
  PanelTitle,
  pillOutline,
  pillPrimary,
} from "@/components/shared/ui";
import { requireSellerPage } from "@/lib/auth/require-seller-page";
import { listOrders } from "@/lib/queries";
import {
  getSellerDashboard,
  type ScheduledWork,
  type SellerDashboard,
} from "@/lib/queries/seller";
import { cn } from "@/lib/utils";
import { MATERIAL_LABEL } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import { currentUnit } from "@/lib/utils/progress";
import {
  formatWibDate,
  formatWibRelative,
  formatWibTime,
} from "@/lib/utils/time";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dasbor" };

const RECENT_ORDERS = 6;
const SHOWN_DECISIONS = 3;

function Stat({
  label,
  value,
  note,
  href,
}: {
  label: string;
  value: string;
  note: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="min-w-0 rounded-[20px] bg-white p-4 transition-colors hover:bg-neutral-50 sm:p-5"
    >
      <p className="text-sm text-neutral-600">{label}</p>
      <p className="mt-2 text-xl font-semibold tracking-tight sm:text-3xl">
        {value}
      </p>
      <p className="mt-1 text-xs text-ink-soft">{note}</p>
    </Link>
  );
}

function PrintingJob({ work }: { work: ScheduledWork }) {
  const percent = work.progress ?? 0;
  return (
    <Link
      href={`/orders/${work.order_id}`}
      className="group flex min-w-0 flex-col"
    >
      <div className="flex h-56 items-center justify-center rounded-xl bg-neutral-100 p-6 transition-colors group-hover:bg-neutral-200/70">
        <LayerStack
          percent={percent}
          color={work.color_hex}
          shape={work.shape}
        />
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-2">
        <p className="text-2xl font-semibold">
          {work.progress === null
            ? "Menunggu durasi"
            : work.late
              ? "Perlu ditutup"
              : `${percent}%`}
        </p>
        <p className="text-xs text-neutral-600">
          {work.quantity > 1
            ? `Buah ke-${currentUnit(percent, work.quantity)} dari ${work.quantity}`
            : "1 buah"}
        </p>
      </div>
      <p className="mt-1 truncate text-sm font-medium">{work.title}</p>
      <p
        className={cn(
          "text-xs",
          work.late ? "font-medium text-red-700" : "text-ink-soft"
        )}
      >
        {work.printer_name},{" "}
        {work.late
          ? `lewat dari perkiraan ${formatWibRelative(work.ends_at)}`
          : `selesai paling lambat ${formatWibRelative(work.ends_at)}`}
      </p>
    </Link>
  );
}

function DecisionItem({
  item,
  primary,
}: {
  item: SellerDashboard["decisions"][number];
  primary: boolean;
}) {
  return (
    <li className="space-y-3 border-t py-4 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{item.title}</p>
          <p className="truncate text-xs text-ink-soft">{item.detail}</p>
        </div>
        {item.price_idr !== null && (
          <p className="text-sm font-semibold">{formatIdr(item.price_idr)}</p>
        )}
      </div>
      <p className="text-xs text-neutral-600">
        {item.note}
        {item.start_at && `, mulai ${formatWibRelative(item.start_at)}`}
      </p>
      <Link
        href={`/orders/${item.order_id}`}
        className={cn(primary ? pillPrimary : pillOutline, "min-h-10 w-full")}
      >
        {item.action}
        <span className="sr-only"> {item.title}</span>
      </Link>
    </li>
  );
}

export default async function DashboardPage() {
  await requireSellerPage("/dashboard");
  const [data, { items }] = await Promise.all([
    getSellerDashboard(),
    listOrders(),
  ]);
  const { decisions, printing, printers, payments, low_filaments: low } = data;
  const now = new Date();

  return (
    <div className="space-y-6">
      <PageHeader
        title={formatWibDate(now)}
        description={`${printing.length} mesin mencetak, ${decisions.length} pesanan menunggu tindakanmu`}
      />
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Stat
            label="Perlu tindakan"
            value={String(decisions.length)}
            note={
              data.calculating.length > 0
                ? `${data.calculating.length} lagi sedang dihitung agen`
                : "tidak ada yang sedang dihitung agen"
            }
            href="/orders"
          />
          <Stat
            label="Sedang dicetak"
            value={String(printing.length)}
            note={`dari ${printers.total} mesin${printers.maintenance ? `, ${printers.maintenance} tidak ready` : ""}`}
            href="/schedule"
          />
          <Stat
            label="Pembayaran diterima"
            value={formatIdr(payments.total_idr)}
            note={`dari ${payments.orders} pesanan, 7 hari terakhir`}
            href="/orders"
          />
          <Stat
            label="Filamen menipis"
            value={String(low.length)}
            note={
              low[0]
                ? `${MATERIAL_LABEL[low[0].material_code]} ${low[0].color_name}, sisa ${Math.round(low[0].available_grams)} g`
                : "semua stok di atas batas isi ulang"
            }
            href="/inventory"
          />
        </div>

        <div className="grid items-stretch gap-4 xl:grid-cols-[2fr_1fr]">
          <Panel>
            <PanelTitle aside={`Perkiraan pukul ${formatWibTime(now)} WIB`}>
              Sedang dicetak
            </PanelTitle>
            {printing.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {printing.map((work) => (
                  <PrintingJob key={work.id} work={work} />
                ))}
              </div>
            ) : (
              <div className="flex h-56 flex-col items-center justify-center rounded-xl bg-neutral-100 p-6 text-center">
                <p className="text-sm font-medium">Semua mesin sedang kosong</p>
                <p className="mt-1 text-xs text-ink-soft">
                  Pesanan yang sudah dibayar bisa dimulai dari halaman
                  pesanannya
                </p>
                <Link
                  href="/schedule"
                  className={cn(pillOutline, "mt-4 min-h-10")}
                >
                  Lihat jadwal
                </Link>
              </div>
            )}
          </Panel>

          <Panel>
            <PanelTitle>Perlu tindakanmu</PanelTitle>
            {decisions.length > 0 ? (
              <ul>
                {decisions.slice(0, SHOWN_DECISIONS).map((item, index) => (
                  <DecisionItem
                    key={item.order_id}
                    item={item}
                    primary={index === 0}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-neutral-600">
                Tidak ada yang menunggu. Penawaran baru dari agen akan muncul di
                sini.
              </p>
            )}
            {decisions.length > SHOWN_DECISIONS && (
              <Link
                href="/orders"
                className="text-sm font-medium underline underline-offset-4"
              >
                {decisions.length - SHOWN_DECISIONS} lagi di daftar pesanan
              </Link>
            )}
            {data.calculating.map((job) => (
              <Link
                key={job.order_id}
                href={`/orders/${job.order_id}`}
                className="mt-4 block border-t pt-4"
              >
                <p className="text-xs font-medium">
                  Agen sedang menghitung {job.title}
                </p>
                <div className="mt-2 flex gap-1" aria-hidden>
                  {Array.from({ length: data.agent_steps }, (_, i) => (
                    <span
                      key={i}
                      className={cn(
                        "h-1 flex-1 rounded-full",
                        i < job.step ? "bg-ink" : "bg-neutral-200"
                      )}
                    />
                  ))}
                </div>
                <p className="mt-2 text-xs text-ink-soft">
                  Langkah {job.step} dari {data.agent_steps}
                </p>
              </Link>
            ))}
          </Panel>
        </div>

        <Panel>
          <PanelTitle
            aside={
              <Link
                href="/orders"
                className="text-sm font-medium text-ink underline underline-offset-4"
              >
                Semua pesanan
              </Link>
            }
          >
            Pesanan terbaru
          </PanelTitle>
          <OrderTable items={items.slice(0, RECENT_ORDERS)} />
        </Panel>
      </div>
    </div>
  );
}
