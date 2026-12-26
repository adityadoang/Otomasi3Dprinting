import type { MaterialCode, Prisma } from "@prisma/client";
import type { BoundingBoxMm } from "@/lib/geometry/types";
import { addMinutes, formatWibDateTime } from "@/lib/utils/time";
import { busySlotWhere, busyUntil } from "./busy";
import { findFreeSlots } from "./find-slots";

const START_STEP_MINUTES = 5;

export type SlotSuggestion = {
  printer_id: string;
  printer_name: string;
  start: string;
  end: string;
  /** Selesai sesudah tanggal yang diminta pembeli. */
  late: boolean;
};

export type SlotConflict = {
  printer_name: string;
  busy_until: string;
  suggestions: SlotSuggestion[];
};

/**
 * Null bila jamnya kosong. Bila terpakai, sarannya jam terdekat di mesin yang
 * sama, lalu mesin lain yang bisa mulai lebih cepat.
 */
export async function findSlotConflict(
  client: Pick<Prisma.TransactionClient, "printer" | "machineSchedule">,
  input: {
    printer_id: string;
    start: Date;
    duration_minutes: number;
    material_code: MaterialCode;
    deadline: Date;
    box: BoundingBoxMm | null;
  }
): Promise<SlotConflict | null> {
  const busy = await client.machineSchedule.findFirst({
    where: busySlotWhere({
      printer_id: input.printer_id,
      start: input.start,
      end: addMinutes(input.start, input.duration_minutes),
    }),
    orderBy: { ends_at: "desc" },
    include: { printer: { select: { name: true } } },
  });
  if (!busy) {
    return null;
  }

  const now = new Date();
  const { slots } = await findFreeSlots(client, {
    material_code: input.material_code,
    duration_minutes: input.duration_minutes,
    earliest_start: input.start > now ? input.start : now,
    box: input.box,
    round_to_minutes: START_STEP_MINUTES,
  });
  const same = slots.find((slot) => slot.printer_id === input.printer_id);
  const other = slots.find(
    (slot) =>
      slot.printer_id !== input.printer_id && (!same || slot.start < same.start)
  );
  return {
    printer_name: busy.printer.name,
    busy_until: busyUntil(busy).toISOString(),
    suggestions: [same, other].flatMap((slot) =>
      slot
        ? [
            {
              printer_id: slot.printer_id,
              printer_name: slot.printer_name,
              start: slot.start.toISOString(),
              end: slot.end.toISOString(),
              late: slot.end > input.deadline,
            },
          ]
        : []
    ),
  };
}

export function describeSlotConflict(conflict: SlotConflict): string {
  return `${conflict.printer_name} terpakai sampai ${formatWibDateTime(conflict.busy_until)}.`;
}
