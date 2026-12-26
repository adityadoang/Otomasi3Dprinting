import type { Prisma, ScheduleStatus } from "@prisma/client";
import { addMinutes } from "@/lib/utils/time";

// Cetakan yang molor belum jelas selesainya, jadi mesinnya dianggap terpakai
// sebentar lagi. Batas periksa lebih pendek supaya usulan tidak langsung basi.
const OVERRUN_MINUTES = 30;
const OVERRUN_CHECK_MINUTES = 15;

/** Kapan mesin benar-benar bebas dari satu jadwal. */
export function busyUntil(
  schedule: { status: ScheduleStatus; ends_at: Date },
  now = new Date()
): Date {
  return schedule.status === "PRINTING" && schedule.ends_at <= now
    ? addMinutes(now, OVERRUN_MINUTES)
    : schedule.ends_at;
}

/** Jadwal yang bertabrakan dengan slot, termasuk cetakan yang molor. */
export function busySlotWhere(
  slot: { printer_id: string; start: Date; end: Date },
  now = new Date()
): Prisma.MachineScheduleWhereInput {
  const overlap: Prisma.MachineScheduleWhereInput = {
    status: { not: "CANCELLED" },
    starts_at: { lt: slot.end },
    ends_at: { gt: slot.start },
  };
  return {
    printer_id: slot.printer_id,
    OR:
      slot.start < addMinutes(now, OVERRUN_CHECK_MINUTES)
        ? [overlap, { status: "PRINTING", ends_at: { lte: now } }]
        : [overlap],
  };
}
