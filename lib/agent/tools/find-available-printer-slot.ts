import type { MaterialCode } from "@prisma/client";
import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { addMinutes } from "@/lib/utils/time";

type CandidateSlot = {
  printer_id: string;
  printer_name: string;
  start_iso: string;
  end_iso: string;
};

export const findAvailablePrinterSlot = tool({
  description:
    "Mencari hingga 3 slot mesin kosong yang aktif, mendukung material pesanan, dan selesai sebelum deadline. Tidak mengunci slot.",
  parameters: z.object({
    material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]),
    duration_minutes: z.number().int().positive(),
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

      const printers = await db.printer.findMany({
        where: {
          status: "ACTIVE",
          supported_materials: {
            has: input.material_code as MaterialCode,
          },
        },
        include: {
          schedules: {
            where: {
              status: { not: "CANCELLED" },
              ends_at: { gt: earliestStart },
            },
            orderBy: { starts_at: "asc" },
          },
        },
      });

      if (printers.length === 0) {
        return {
          found: false,
          candidate_slots: [],
          reason_if_not_found: `Tidak ada mesin berstatus ACTIVE yang mendukung material ${input.material_code}.`,
        };
      }

      const candidates: CandidateSlot[] = [];

      for (const printer of printers) {
        let cursor = new Date(earliestStart);

        for (const sched of printer.schedules) {
          const candidateEnd = addMinutes(cursor, input.duration_minutes);
          if (candidateEnd <= sched.starts_at && candidateEnd <= deadline) {
            candidates.push({
              printer_id: printer.id,
              printer_name: printer.name,
              start_iso: cursor.toISOString(),
              end_iso: candidateEnd.toISOString(),
            });
            break;
          }
          if (sched.ends_at > cursor) {
            cursor = new Date(sched.ends_at);
          }
        }

        const alreadyPickedForPrinter = candidates.some(
          (c) => c.printer_id === printer.id
        );
        if (!alreadyPickedForPrinter) {
          const tailEnd = addMinutes(cursor, input.duration_minutes);
          if (tailEnd <= deadline) {
            candidates.push({
              printer_id: printer.id,
              printer_name: printer.name,
              start_iso: cursor.toISOString(),
              end_iso: tailEnd.toISOString(),
            });
          }
        }
      }

      candidates.sort(
        (a, b) =>
          new Date(a.start_iso).getTime() - new Date(b.start_iso).getTime()
      );
      const topThree = candidates.slice(0, 3);

      return {
        found: topThree.length > 0,
        candidate_slots: topThree,
        reason_if_not_found:
          topThree.length > 0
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
