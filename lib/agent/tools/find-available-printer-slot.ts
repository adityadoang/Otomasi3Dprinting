import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { modelBox } from "@/lib/printers/fit";
import { findFreeSlots } from "@/lib/scheduling/find-slots";
import { MATERIAL_LABEL } from "@/lib/utils/labels";
import { addMinutes, toWibIso } from "@/lib/utils/time";
import type { AgentRunContext } from "./context";

export const createFindSlotTool = (run: AgentRunContext) =>
  tool({
    description:
      "Mencari hingga 3 slot mesin kosong yang aktif, mendukung material pesanan, muat untuk ukuran modelnya, dan selesai sebelum deadline. Tidak mengunci slot.",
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
              "Durasi cetak melebihi sisa waktu sebelum tanggal yang diminta.",
          };
        }

        const order = await db.order.findUnique({
          where: { id: run.orderId },
          select: { model_file: { select: { geometry_metadata: true } } },
        });
        const { slots, compatiblePrinters } = await findFreeSlots(db, {
          material_code: input.material_code,
          duration_minutes: input.duration_minutes,
          earliest_start: earliestStart,
          deadline,
          box: modelBox(order?.model_file?.geometry_metadata),
          // Jam yang dibaca agen tidak memuat milidetik, jadi dibulatkan ke atas.
          round_to_minutes: 1,
        });

        if (compatiblePrinters === 0) {
          return {
            found: false,
            candidate_slots: [],
            reason_if_not_found: `Tidak ada mesin siap pakai yang mendukung ${MATERIAL_LABEL[input.material_code]} dan muat untuk ukuran model ini.`,
          };
        }

        return {
          found: slots.length > 0,
          candidate_slots: slots.slice(0, 3).map((slot) => ({
            printer_id: slot.printer_id,
            printer_name: slot.printer_name,
            start_iso: toWibIso(slot.start),
            end_iso: toWibIso(slot.end),
          })),
          reason_if_not_found:
            slots.length > 0
              ? null
              : "Seluruh mesin yang kompatibel sudah terisi jadwal sampai melewati tanggal yang diminta.",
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
