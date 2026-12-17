import type { MaterialCode, Prisma } from "@prisma/client";
import { addMinutes } from "@/lib/utils/time";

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
  }
): Promise<{ slots: FreeSlot[]; compatiblePrinters: number }> {
  const printers = await client.printer.findMany({
    where: {
      status: "ACTIVE",
      supported_materials: { has: input.material_code },
    },
    include: {
      schedules: {
        where: {
          status: { not: "CANCELLED" },
          ends_at: { gt: input.earliest_start },
        },
        orderBy: { starts_at: "asc" },
      },
    },
  });

  const slots = printers.flatMap((printer) => {
    let start = input.earliest_start;
    for (const busy of printer.schedules) {
      if (addMinutes(start, input.duration_minutes) <= busy.starts_at) {
        break;
      }
      if (busy.ends_at > start) {
        start = busy.ends_at;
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
