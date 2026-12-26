import Link from "next/link";
import { Wrench } from "lucide-react";
import { NowScroller } from "@/components/seller/NowScroller";
import { ColorDot, Panel } from "@/components/shared/ui";
import { BOARD_DAYS, type ScheduleBoardData } from "@/lib/queries/seller";
import { cn } from "@/lib/utils";
import { MATERIAL_LABEL, PRINTER_STATUS_LABEL } from "@/lib/utils/labels";
import {
  addMinutes,
  formatWibDay,
  formatWibRelative,
  formatWibTime,
  wibDayIndex,
} from "@/lib/utils/time";

const BOARD_MINUTES = BOARD_DAYS * 24 * 60;
const HOURS = [0, 6, 12, 18];
const LANE_HEIGHT = 84;
const PROGRESS_SEGMENTS = 16;

type Block = {
  key: string;
  order_id: string;
  title: string;
  color_hex: string | null;
  starts_at: string;
  ends_at: string;
  left: number;
  width: number;
  kind: "work" | "done" | "offer";
  progress: number | null;
  note: string;
};

/** Usulan yang waktunya sama ditaruh di baris berbeda supaya tidak bertumpuk. */
function intoLanes(blocks: Block[]): Block[][] {
  const lanes: Block[][] = [];
  for (const block of [...blocks].sort((a, b) => a.left - b.left)) {
    const lane = lanes.find((row) => {
      const last = row[row.length - 1];
      return last.left + last.width <= block.left + 0.01;
    });
    if (lane) {
      lane.push(block);
    } else {
      lanes.push([block]);
    }
  }
  return lanes.length > 0 ? lanes : [[]];
}

function ScheduleBlock({ block }: { block: Block }) {
  const time = `${formatWibRelative(block.starts_at)} sampai ${formatWibRelative(block.ends_at)}`;
  return (
    <Link
      href={`/orders/${block.order_id}`}
      title={`${block.title}, ${time}`}
      style={{ left: `${block.left}%`, width: `${block.width}%` }}
      className={cn(
        "absolute inset-y-1.5 flex min-w-3 flex-col justify-between overflow-hidden rounded-xl px-3 py-2 transition-opacity hover:opacity-85",
        block.kind === "work" && "bg-ink text-white",
        block.kind === "done" && "bg-neutral-300 text-ink",
        block.kind === "offer" &&
          "border border-dashed border-amber-700 bg-amber-100 text-amber-900"
      )}
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-sm font-medium">
          <ColorDot
            hex={block.color_hex}
            className={block.kind === "work" ? "border-white/60" : undefined}
          />
          <span className="truncate">{block.title}</span>
        </span>
        <span className="block truncate text-xs opacity-80">
          {formatWibTime(block.starts_at)} sampai {formatWibTime(block.ends_at)}
        </span>
      </span>
      {block.progress !== null ? (
        <span
          className="flex gap-0.5"
          role="img"
          aria-label={`Sedang dicetak, sekitar ${block.progress}%`}
        >
          {Array.from({ length: PROGRESS_SEGMENTS }, (_, i) => (
            <span
              key={i}
              className={cn(
                "h-1 flex-1 rounded-full",
                i < Math.round((block.progress! / 100) * PROGRESS_SEGMENTS)
                  ? "bg-white"
                  : "bg-white/25"
              )}
            />
          ))}
        </span>
      ) : (
        <span className="truncate text-xs font-medium">{block.note}</span>
      )}
    </Link>
  );
}

export function ScheduleBoard({ board }: { board: ScheduleBoardData }) {
  const start = new Date(board.start).getTime();
  const now = new Date();
  const percentAt = (date: string | Date) =>
    Math.min(
      100,
      Math.max(
        0,
        ((new Date(date).getTime() - start) / 60_000 / BOARD_MINUTES) * 100
      )
    );
  const place = (startsAt: string, endsAt: string) => {
    const left = percentAt(startsAt);
    return { left, width: percentAt(endsAt) - left };
  };
  const nowAt = percentAt(now);
  const nowVisible = nowAt > 0 && nowAt < 100;

  const blocksOf = (printerId: string): Block[] =>
    [
      ...board.works
        .filter((work) => work.printer_id === printerId)
        .map((work): Block => {
          // Cetakan yang molor digambar sampai sekarang.
          const endsAt = work.late ? now.toISOString() : work.ends_at;
          const done = work.status === "DONE";
          return {
            key: work.id,
            order_id: work.order_id,
            title: work.title,
            color_hex: work.color_hex,
            starts_at: work.starts_at,
            ends_at: work.ends_at,
            ...place(work.starts_at, endsAt),
            kind: done ? "done" : "work",
            progress: work.progress,
            note: done ? "Selesai" : "Mengantre",
          };
        }),
      ...board.proposals
        .filter((offer) => offer.printer_id === printerId)
        .map(
          (offer): Block => ({
            key: `usulan-${offer.order_id}`,
            order_id: offer.order_id,
            title: offer.title,
            color_hex: offer.color_hex,
            starts_at: offer.starts_at,
            ends_at: offer.ends_at,
            ...place(offer.starts_at, offer.ends_at),
            kind: "offer",
            progress: null,
            note:
              offer.status === "AWAITING_PAYMENT"
                ? "Menunggu pembayaran"
                : "Menunggu persetujuan",
          })
        ),
    ].filter((block) => block.width > 0);

  const days = Array.from({ length: BOARD_DAYS }, (_, i) =>
    addMinutes(new Date(board.start), i * 24 * 60)
  );
  const printers = [...board.printers].sort(
    (a, b) => Number(b.status === "ACTIVE") - Number(a.status === "ACTIVE")
  );
  const dayLabel = (day: Date) =>
    ({ [-1]: "Kemarin", 0: "Hari ini", 1: "Besok" })[
      wibDayIndex(day) - wibDayIndex(now)
    ];
  const grid = "grid grid-cols-[6.5rem_1fr] gap-3 sm:grid-cols-[11rem_1fr]";

  return (
    <Panel>
      <NowScroller startsAt={board.start}>
        <div className="relative min-w-[56rem]">
          <div className={grid}>
            <span />
            <div className="relative grid grid-cols-2 pb-7">
              {days.map((day) => (
                <div key={day.toISOString()}>
                  <p className="text-sm font-semibold">
                    {new Intl.DateTimeFormat("id-ID", {
                      timeZone: "Asia/Jakarta",
                      weekday: "long",
                    }).format(day)}
                    , {formatWibDay(day)}{" "}
                    <span className="text-xs font-normal text-ink-soft">
                      {dayLabel(day)}
                    </span>
                  </p>
                  <div className="mt-1 grid grid-cols-4 text-xs text-ink-soft">
                    {HOURS.map((hour) => (
                      <span key={hour}>{String(hour).padStart(2, "0")}.00</span>
                    ))}
                  </div>
                </div>
              ))}
              {nowVisible && (
                <span
                  data-now
                  className="absolute bottom-0 -translate-x-1/2 rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-ink"
                  style={{ left: `${nowAt}%` }}
                >
                  <span className="sr-only">Sekarang </span>
                  {formatWibTime(now)}
                </span>
              )}
            </div>
          </div>

          {printers.map((printer) => (
            <div key={printer.id} className={cn(grid, "border-t")}>
              <div data-label
                className="sticky left-0 z-10 flex flex-col justify-center bg-card py-3 pr-2">
                <p className="text-sm font-semibold">{printer.name}</p>
                <p className="text-xs text-ink-soft">
                  {printer.materials.map((m) => MATERIAL_LABEL[m]).join(", ")}
                </p>
              </div>
              <div className="relative">
                {nowVisible && (
                  <span
                    className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-brand"
                    style={{ left: `${nowAt}%` }}
                    aria-hidden
                  />
                )}
                {printer.status === "ACTIVE" ? (
                  intoLanes(blocksOf(printer.id)).map((lane, index) => (
                    <div
                      key={index}
                      className="relative"
                      style={{ height: LANE_HEIGHT }}
                    >
                      {lane.map((block) => (
                        <ScheduleBlock key={block.key} block={block} />
                      ))}
                    </div>
                  ))
                ) : (
                  <div className="py-1.5" style={{ height: LANE_HEIGHT }}>
                    <div className="relative flex h-full items-center gap-3 rounded-xl bg-red-100 px-4 text-sm text-red-700">
                      <Wrench className="h-4 w-4" strokeWidth={1.5} aria-hidden />
                      <span className="flex-1 font-medium">
                        {PRINTER_STATUS_LABEL[printer.status] ?? "Rusak"}
                      </span>
                      {printer.blocked_orders.length > 0 && (
                        <span className="text-xs">
                          {printer.blocked_orders.join(", ")} menunggu bahan mesin
                          ini
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </NowScroller>
    </Panel>
  );
}
