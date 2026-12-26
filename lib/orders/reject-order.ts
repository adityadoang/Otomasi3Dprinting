import type { OrderStatus } from "@prisma/client";
import { appendNextCheckpointLog } from "@/lib/agent/logger";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { serializable } from "@/lib/transaction";
import { REJECTABLE_STATUSES } from "./statuses";

/** Menolak pesanan sebelum tagihan dikirim. Alasannya terlihat oleh pembeli. */
export async function rejectOrder(
  orderId: string,
  input: { rejected_by: string; reason: string }
) {
  return serializable(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: {
        id: orderId,
        status: { in: [...REJECTABLE_STATUSES] as OrderStatus[] },
      },
      data: { status: "CANCELLED", reject_reason: input.reason },
    });
    if (count === 0) {
      const exists = await tx.order.count({ where: { id: orderId } });
      throw exists
        ? new AppError(
            ERROR_CODES.INVALID_STATE,
            "Pesanan ini sudah tidak bisa ditolak.",
            409
          )
        : new AppError(
            ERROR_CODES.NOT_FOUND,
            "Pesanan tidak ditemukan.",
            404
          );
    }

    await tx.quotation.updateMany({
      where: { order_id: orderId, status: "PENDING_APPROVAL" },
      data: { status: "REJECTED", reject_reason: input.reason },
    });
    const run = await tx.agentRun.findFirst({
      where: {
        order_id: orderId,
        status: { in: ["RUNNING", "AWAITING_APPROVAL"] },
      },
      orderBy: { started_at: "desc" },
    });
    if (run) {
      await tx.agentRun.update({
        where: { id: run.id },
        data: { status: "REJECTED", finished_at: new Date() },
      });
      // Agen yang masih berjalan menulis nomor langkahnya sendiri.
      if (run.status === "AWAITING_APPROVAL") {
        await appendNextCheckpointLog(
          run.id,
          `Pesanan ditolak oleh ${input.rejected_by}. Alasan: ${input.reason}`,
          undefined,
          tx
        );
      }
    }
    return { order_id: orderId, status: "CANCELLED" as const };
  });
}
