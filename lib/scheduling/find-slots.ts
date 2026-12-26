import type { MaterialCode, Prisma } from "@prisma/client";
import type { BoundingBoxMm } from "@/lib/geometry/types";
import { fitsPrinter } from "@/lib/printers/fit";
import { addMinutes } from "@/lib/utils/time";
import { busyUntil } from "./busy";

export type FreeSlot = {
  printer_id: string;
  printer_name: string;
  start: Date;
  end: Date;
};

/** Slot paling awal di tiap mesin yang cocok, diurutkan dari yang tercepat. */
export async function findFreeSlots(
  client: Pick<Prisma.TransactionClient, "printer">,
  input: {
    material_code: MaterialCode;
    duration_minutes: number;
    earliest_start: Date;
    deadline?: Date;
    /** Ukuran model; mesin yang mejanya terlalu kecil dilewati. */
    box?: BoundingBoxMm | null;
    /** Bulatkan jam mulai ke atas, supaya bisa ditulis di formulir. */
    round_to_minutes?: number;
  }
): Promise<{ slots: FreeSlot[]; compatiblePrinters: number }> {
  const roundMs = (input.round_to_minutes ?? 0) * 60_000;
  const round = (date: Date) =>
    roundMs ? new Date(Math.ceil(date.getTime() / roundMs) * roundMs) : date;

  const candidates = await client.printer.findMany({
    where: {
      status: "ACTIVE",
      supported_materials: { has: input.material_code },
    },
    include: {
      schedules: {
        where: {
          status: { not: "CANCELLED" },
          OR: [
            { ends_at: { gt: input.earliest_start } },
            { status: "PRINTING" },
          ],
        },
        orderBy: { starts_at: "asc" },
      },
    },
  });

  const printers = candidates.filter((printer) =>
    fitsPrinter(input.box ?? null, printer.build_volume_mm)
  );

  const slots = printers.flatMap((printer) => {
    let start = round(input.earliest_start);
    for (const busy of printer.schedules) {
      if (addMinutes(start, input.duration_minutes) <= busy.starts_at) {
        break;
      }
      const freeAt = busyUntil(busy);
      if (freeAt > start) {
        start = round(freeAt);
      }
    }
    const end = addMinutes(start, input.duration_minutes);
    return input.deadline && end > input.deadline
      ? []
      : [{ printer_id: printer.id, printer_name: printer.name, start, end }];
  });

  slots.sort((a, b) => a.start.getTime() - b.start.getTime());
  return { slots, compatiblePrinters: printers.length };
}
