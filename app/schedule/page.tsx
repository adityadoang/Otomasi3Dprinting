import type { Metadata } from "next";
import Link from "next/link";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
import { PrinterManager } from "@/components/seller/PrinterManager";
import { ScheduleBoard } from "@/components/seller/ScheduleBoard";
import {
  Fact,
  PageHeader,
  Panel,
  PanelTitle,
  pillPrimary,
} from "@/components/shared/ui";
import { requireSellerPage } from "@/lib/auth/require-seller-page";
import { listAllPrinters } from "@/lib/printers/service";
import { BOARD_DAYS, getScheduleBoard } from "@/lib/queries/seller";
import { formatDuration } from "@/lib/utils/labels";
import {
  addMinutes,
  formatWibDay,
  formatWibRelative,
  formatWibTime,
} from "@/lib/utils/time";
import { wibDaysFromNow } from "@/lib/utils/wib-days";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Jadwal mesin" };

const MAX_OFFSET_DAYS = 60;

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ geser?: string | string[] }>;
}) {
  await requireSellerPage("/schedule");
  const requested = Number((await searchParams).geser);
  const offset = Number.isInteger(requested)
    ? Math.max(-MAX_OFFSET_DAYS, Math.min(MAX_OFFSET_DAYS, requested))
    : 0;
  const [board, allPrinters] = await Promise.all([
    getScheduleBoard(wibDaysFromNow(offset, 0)),
    listAllPrinters(),
  ]);
  const lastDay = addMinutes(
    new Date(board.start),
    (BOARD_DAYS - 1) * 24 * 60
  );
  const offer = board.proposals.find((p) => p.status === "AWAITING_APPROVAL");
  const arrow =
    "flex h-11 w-11 items-center justify-center rounded-full bg-white transition-colors hover:bg-neutral-200";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Jadwal mesin"
        description="Mesin berjalan 24 jam. Pesanan masuk otomatis setelah pembayarannya diterima."
      >
        <Link
          href={`/schedule?geser=${offset - BOARD_DAYS}`}
          aria-label="Hari sebelumnya"
          className={arrow}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Link>
        <Link
          href="/schedule"
          title="Kembali ke hari ini"
          className="flex h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-medium transition-colors hover:bg-neutral-200"
        >
          <Calendar className="h-4 w-4" strokeWidth={1.5} aria-hidden />
          {formatWibDay(board.start)} sampai {formatWibDay(lastDay)}
        </Link>
        <Link
          href={`/schedule?geser=${offset + BOARD_DAYS}`}
          aria-label="Hari berikutnya"
          className={arrow}
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </PageHeader>

      <div className="space-y-4">
        <ScheduleBoard board={board} />

        <PrinterManager printers={allPrinters} />

        <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
          <Panel>
            {offer ? (
              <div className="flex h-full flex-col">
                <PanelTitle aside={<StatusBadge status={offer.status} />}>
                  Usulan agen untuk {offer.title}
                </PanelTitle>
                <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  <Fact label="Mesin">{offer.printer_name}</Fact>
                  <Fact label="Mulai">
                    <span className="inline-block first-letter:uppercase">
                      {formatWibRelative(offer.starts_at)}
                    </span>
                  </Fact>
                  <Fact label="Selesai paling lambat">
                    <span className="inline-block first-letter:uppercase">
                      {formatWibRelative(offer.ends_at)}
                    </span>
                  </Fact>
                  <Fact label="Lama mesin terpakai">
                    {formatDuration(offer.max_print_minutes)}
                  </Fact>
                </dl>
                <p className="my-5 text-sm text-neutral-600">
                  {offer.reasoning_summary} Jadwal ini belum mengikat dan
                  dihitung ulang setelah pembeli membayar.
                </p>
                <div className="mt-auto">
                  <Link
                    href={`/orders/${offer.order_id}`}
                    className={pillPrimary}
                  >
                    Periksa pesanan
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <PanelTitle>Usulan agen</PanelTitle>
                <p className="text-sm text-neutral-600">
                  Tidak ada usulan jadwal yang menunggu persetujuan.
                </p>
              </>
            )}
          </Panel>

          <Panel>
            <PanelTitle>Selesai berikutnya, paling lambat</PanelTitle>
            {board.next.length > 0 ? (
              <ul>
                {board.next.map((work) => (
                  <li key={work.id}>
                    <Link
                      href={`/orders/${work.order_id}`}
                      className="flex items-center gap-4 border-t py-3"
                    >
                      <span className="w-16 text-xl font-semibold">
                        {formatWibTime(work.ends_at)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {work.title}
                        </span>
                        <span className="block text-xs text-ink-soft">
                          {work.printer_name}, {formatWibDay(work.ends_at)}
                        </span>
                      </span>
                      <span className="text-sm text-neutral-600">
                        {work.progress === null
                          ? "Mengantre"
                          : work.late
                            ? "Terlambat"
                            : `${work.progress}%`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-neutral-600">
                Belum ada pesanan yang dijadwalkan.
              </p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
