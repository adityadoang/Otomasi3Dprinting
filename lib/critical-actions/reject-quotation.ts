import { Prisma } from "@prisma/client";
import { appendNextCheckpointLog } from "@/lib/agent/logger";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";

export async function rejectQuotationTx(
  quotationId: string,
  input: { rejected_by: string; reason: string }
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
          `Quotation berstatus ${quotation.status} dan tidak dapat ditolak.`,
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

      const rejectedAt = new Date();

      const updatedQuotation = await tx.quotation.update({
        where: { id: quotation.id },
        data: {
          status: "REJECTED",
          reject_reason: input.reason,
        },
      });

      const updatedOrder = await tx.order.update({
        where: { id: quotation.order_id },
        data: { status: "NEEDS_REVISION" },
      });

      const updatedRun = await tx.agentRun.update({
        where: { id: quotation.agent_run_id },
        data: {
          status: "REJECTED",
          finished_at: rejectedAt,
        },
      });

      await appendNextCheckpointLog(
        quotation.agent_run_id,
        `Ditolak oleh ${input.rejected_by}. Alasan: ${input.reason}`,
        undefined,
        tx
      );

      return {
        quotation_id: updatedQuotation.id,
        status: updatedQuotation.status,
        order_status: updatedOrder.status,
        agent_run_status: updatedRun.status,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
}
