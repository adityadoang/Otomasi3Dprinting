import { Prisma } from "@prisma/client";
import { appendNextCheckpointLog } from "@/lib/agent/logger";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { fitsPrinter, modelBox } from "@/lib/printers/fit";
import {
  describeSlotConflict,
  findSlotConflict,
} from "@/lib/scheduling/slot-conflict";
import { formatIdr } from "@/lib/utils/money";
import { MAX_AHEAD_MS, addMinutes, formatWibDateTime } from "@/lib/utils/time";
import {
  parsePriceComponents,
  type PriceComponents,
  summarizePriceComponents,
} from "./price-components";

// Penjual butuh beberapa menit untuk mengisi formulirnya.
const PAST_TOLERANCE_MS = 10 * 60_000;

export type EditQuotationInput = {
  max_price_idr?: number;
  printer_id?: string;
  proposed_start?: string;
  price_components?: PriceComponents;
};

export async function editPendingQuotation(
  quotationId: string,
  input: EditQuotationInput
) {
  return db.$transaction(
    async (tx) => {
      const existing = await tx.quotation.findUnique({
        where: { id: quotationId },
        include: {
          printer: true,
          order: { include: { model_file: true } },
        },
      });

      if (!existing) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          "Quotation tidak ditemukan.",
          404
        );
      }

      if (existing.status !== "PENDING_APPROVAL") {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          `Quotation berstatus ${existing.status} dan tidak dapat diubah.`,
          409
        );
      }

      const nextPrinterId = input.printer_id ?? existing.printer_id;
      const nextStart = input.proposed_start
        ? new Date(input.proposed_start)
        : existing.proposed_start;
      // Formulir selalu mengirim jam mulai, dibulatkan ke menit.
      const startChanged =
        input.proposed_start !== undefined &&
        nextStart !== null &&
        Math.abs(
          nextStart.getTime() - (existing.proposed_start?.getTime() ?? 0)
        ) >= 60_000;
      if (startChanged) {
        const wait = nextStart.getTime() - Date.now();
        if (wait < -PAST_TOLERANCE_MS || wait > MAX_AHEAD_MS) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            wait < 0
              ? "Jam mulai sudah lewat. Pilih jam yang akan datang."
              : "Jam mulai paling jauh satu tahun dari sekarang.",
            400
          );
        }
      }
      const nextEnd = nextStart
        ? addMinutes(nextStart, existing.max_print_minutes)
        : null;
      // Hitungan server terkunci: komponen hanya bisa menurunkan harga.
      const ceiling = existing.price_ceiling_idr;
      const saved = parsePriceComponents(existing.price_components);
      let limit = saved
        ? Math.min(ceiling, summarizePriceComponents(saved).total)
        : ceiling;
      let nextHpp = existing.hpp_idr;
      let nextMarginPercent = Number(existing.margin_percent);
      let nextPrice = input.max_price_idr ?? existing.max_price_idr;

      if (input.price_components) {
        const summary = summarizePriceComponents(input.price_components);
        if (summary.total < 1000) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            "Total komponen harga minimal Rp1.000.",
            400
          );
        }
        if (summary.total > ceiling) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            `Total komponen tidak boleh melewati hitungan agen, ${formatIdr(ceiling)}.`,
            400
          );
        }
        limit = summary.total;
        nextHpp = summary.hpp_idr;
        nextMarginPercent = Math.min(nextMarginPercent, summary.margin_percent);
        nextPrice = input.max_price_idr ?? summary.total;
      }

      if (nextPrice > limit) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          limit < ceiling
            ? `Harga maksimal tidak boleh melewati total komponen yang kamu simpan, ${formatIdr(limit)}.`
            : `Harga maksimal tidak boleh melewati hitungan agen, ${formatIdr(ceiling)}.`,
          400
        );
      }

      if (nextPrinterId) {
        const printer = await tx.printer.findUnique({
          where: { id: nextPrinterId },
        });
        if (!printer || printer.status !== "ACTIVE") {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            "Mesin printer yang dipilih tidak aktif atau tidak ditemukan.",
            400
          );
        }

        if (!printer.supported_materials.includes(existing.material_code)) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            `Printer ${printer.name} tidak mendukung material ${existing.material_code}.`,
            400
          );
        }

        const box = modelBox(existing.order.model_file?.geometry_metadata);
        if (!fitsPrinter(box, printer.build_volume_mm)) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            `Model ini tidak muat di ${printer.name} (${printer.build_volume_mm} mm).`,
            400
          );
        }

        if (nextStart && nextEnd) {
          const conflict = await findSlotConflict(tx, {
            printer_id: nextPrinterId,
            start: nextStart,
            duration_minutes: existing.max_print_minutes,
            material_code: existing.material_code,
            deadline: existing.order.deadline,
            box,
          });

          if (conflict) {
            throw new AppError(
              ERROR_CODES.SLOT_CONFLICT,
              describeSlotConflict(conflict),
              409,
              { conflict }
            );
          }
        }
      }

      const changes: string[] = [];
      if (input.price_components) {
        changes.push(
          `total komponen harga menjadi ${formatIdr(limit)}`
        );
      }
      if (
        input.max_price_idr !== undefined &&
        input.max_price_idr !== existing.max_price_idr
      ) {
        changes.push(
          `harga maksimal dari ${formatIdr(existing.max_price_idr)} menjadi ${formatIdr(input.max_price_idr)}`
        );
      }
      if (
        input.printer_id !== undefined &&
        input.printer_id !== existing.printer_id
      ) {
        const printer = await tx.printer.findUnique({
          where: { id: input.printer_id },
          select: { name: true },
        });
        changes.push(`mesin menjadi ${printer?.name ?? "tidak dikenal"}`);
      }
      if (
        input.proposed_start !== undefined &&
        nextStart &&
        nextStart.getTime() !== existing.proposed_start?.getTime()
      ) {
        changes.push(`jam mulai menjadi ${formatWibDateTime(nextStart)}`);
      }

      const updated = await tx.quotation.update({
        where: { id: quotationId },
        data: {
          ...(input.price_components
            ? {
                price_components: input.price_components,
                hpp_idr: nextHpp,
                margin_percent: nextMarginPercent,
              }
            : {}),
          max_price_idr: nextPrice,
          printer_id: nextPrinterId,
          proposed_start: nextStart,
          proposed_end: nextEnd,
        },
        include: {
          printer: { select: { id: true, name: true } },
        },
      });

      if (changes.length > 0) {
        await appendNextCheckpointLog(
          existing.agent_run_id,
          `Penawaran diubah penjual: ${changes.join("; ")}`,
          undefined,
          tx
        );
      }

      return {
        id: updated.id,
        quotation_code: updated.quotation_code,
        order_id: updated.order_id,
        status: updated.status,
        material_code: updated.material_code,
        color_name: updated.color_name,
        quantity: updated.quantity,
        filament_grams_total: Number(updated.filament_grams_total),
        print_minutes_total: updated.print_minutes_total,
        printer: updated.printer,
        proposed_start: updated.proposed_start?.toISOString() ?? null,
        proposed_end: updated.proposed_end?.toISOString() ?? null,
        hpp_idr: updated.hpp_idr,
        rounded_price_idr: updated.rounded_price_idr,
        max_price_idr: updated.max_price_idr,
        margin_percent: Number(updated.margin_percent),
        reasoning_summary: updated.reasoning_summary,
        created_at: updated.created_at.toISOString(),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}
