import { Prisma } from "@prisma/client";
import { appendNextCheckpointLog } from "@/lib/agent/logger";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { lockPrinterSlot } from "./lock-printer-slot";
import { markQuotationSentReady } from "./mark-quotation-sent-ready";
import { reserveFilamentStock } from "./reserve-filament-stock";

export async function approveQuotationTx(
  quotationId: string,
  input: { approved_by: string; note?: string }
) {
  return db.$transaction(
    async (tx) => {
      const quotation = await tx.quotation.findUnique({
        where: { id: quotationId },
        include: { agent_run: true },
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

      const schedule = await lockPrinterSlot(tx, quotation);
      const reservation = await reserveFilamentStock(tx, quotation);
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
        locked_schedule_id: schedule.id,
        reserved_grams: reservation.reservedGrams,
        approved_at: approvedAt.toISOString(),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}
