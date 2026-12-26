import { Prisma } from "@prisma/client";
import { appendNextCheckpointLog } from "@/lib/agent/logger";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { fitsPrinter, modelBox } from "@/lib/printers/fit";
import { assertSlotFree } from "./lock-printer-slot";
import { markQuotationSentReady } from "./mark-quotation-sent-ready";
import { assertStockAvailable } from "./reserve-filament-stock";

export async function approveQuotationTx(
  quotationId: string,
  input: { approved_by: string; note?: string }
) {
  return db.$transaction(
    async (tx) => {
      const quotation = await tx.quotation.findUnique({
        where: { id: quotationId },
        include: {
          agent_run: true,
          printer: true,
          order: { include: { model_file: true } },
        },
      });

      if (!quotation) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          "Quotation tidak ditemukan.",
          404
        );
      }

      if (quotation.status !== "PENDING_APPROVAL") {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          `Quotation berstatus ${quotation.status} dan tidak dapat disetujui.`,
          409
        );
      }

      if (quotation.agent_run.status !== "AWAITING_APPROVAL") {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          `Agent run berstatus ${quotation.agent_run.status} dan tidak berada pada checkpoint persetujuan.`,
          409
        );
      }

      // Slot dan stok baru dipesan setelah pembayaran masuk. Di sini hanya
      // dipastikan tagihannya masih bisa dipenuhi.
      if (
        !quotation.printer_id ||
        !quotation.proposed_start ||
        !quotation.proposed_end
      ) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          "Mesin dan jadwal harus ditentukan sebelum tagihan dikirim.",
          400
        );
      }
      const box = modelBox(quotation.order.model_file?.geometry_metadata);
      if (
        quotation.printer &&
        !fitsPrinter(box, quotation.printer.build_volume_mm)
      ) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          `Model ini tidak muat di ${quotation.printer.name}. Pilih mesin lain atau tolak pesanannya.`,
          400
        );
      }
      await assertSlotFree(tx, {
        printer_id: quotation.printer_id,
        start: quotation.proposed_start,
        end: quotation.proposed_end,
      });
      await assertStockAvailable(tx, {
        material_code: quotation.material_code,
        color_name: quotation.color_name,
        grams: Number(quotation.max_filament_grams),
      });
      const { quotation: updatedQuotation, order: updatedOrder, approvedAt } =
        await markQuotationSentReady(
          tx,
          quotation.id,
          quotation.order_id,
          input.approved_by
        );

      await tx.agentRun.update({
        where: { id: quotation.agent_run_id },
        data: {
          status: "COMPLETED",
          finished_at: approvedAt,
        },
      });

      const noteSuffix = input.note?.trim() ? ` Catatan: ${input.note.trim()}` : "";
      await appendNextCheckpointLog(
        quotation.agent_run_id,
        `Disetujui oleh ${input.approved_by}.${noteSuffix}`,
        undefined,
        tx
      );

      return {
        quotation_id: updatedQuotation.id,
        status: updatedQuotation.status,
        order_status: updatedOrder.status,
        max_price_idr: updatedQuotation.max_price_idr,
        approved_at: approvedAt.toISOString(),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}
