import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { findFreeSlots } from "@/lib/scheduling/find-slots";
import { addMinutes } from "@/lib/utils/time";

export const findAvailablePrinterSlot = tool({
  description:
    "Mencari hingga 3 slot mesin kosong yang aktif, mendukung material pesanan, dan selesai sebelum deadline. Tidak mengunci slot.",
  inputSchema: z.object({
    material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]),
    duration_minutes: z
      .number()
      .int()
      .positive()
      .describe("max_print_minutes dari calculate_print_estimate"),
    deadline_iso: z.string().datetime({ offset: true }),
    earliest_start_iso: z.string().datetime({ offset: true }).optional(),
  }),
  execute: async (input) => {
    try {
      const deadline = new Date(input.deadline_iso);
      const now = new Date();
      const requestedEarliest = input.earliest_start_iso
        ? new Date(input.earliest_start_iso)
        : now;
      const earliestStart = requestedEarliest > now ? requestedEarliest : now;

      if (addMinutes(earliestStart, input.duration_minutes) > deadline) {
        return {
          found: false,
          candidate_slots: [],
          reason_if_not_found:
            "Durasi cetak melebihi sisa waktu sebelum deadline yang diminta.",
        };
      }

      const { slots, compatiblePrinters } = await findFreeSlots(db, {
        material_code: input.material_code,
        duration_minutes: input.duration_minutes,
        earliest_start: earliestStart,
        deadline,
      });

      if (compatiblePrinters === 0) {
        return {
          found: false,
          candidate_slots: [],
          reason_if_not_found: `Tidak ada mesin berstatus ACTIVE yang mendukung material ${input.material_code}.`,
        };
      }

      return {
        found: slots.length > 0,
        candidate_slots: slots.slice(0, 3).map((slot) => ({
          printer_id: slot.printer_id,
          printer_name: slot.printer_name,
          start_iso: slot.start.toISOString(),
          end_iso: slot.end.toISOString(),
        })),
        reason_if_not_found:
          slots.length > 0
            ? null
            : "Seluruh mesin yang kompatibel sudah terisi jadwal hingga melewati deadline.",
      };
    } catch (err: unknown) {
      return {
        error: {
          code: "DB_UNAVAILABLE",
          message:
            err instanceof Error
              ? err.message
              : "Gagal mencari slot jadwal mesin.",
        },
      };
    }
  },
});
