import type { OrderStatus, Prisma } from "@prisma/client";
import { appendNextCheckpointLog } from "@/lib/agent/logger";
import { recordWaste } from "@/lib/critical-actions/record-waste";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { reconcileRefund } from "@/lib/payments/balance";
import { syncOrderPayments } from "@/lib/payments/service";
import { serializable } from "@/lib/transaction";
import {
  BUYER_CANCELLABLE_STATUSES,
  SELLER_CANCELLABLE_STATUSES,
} from "./statuses";

/** Melepas mesin dan stok yang sudah dipesan untuk pesanan ini. */
async function releaseSchedules(
  tx: Prisma.TransactionClient,
  orderId: string,
  wastedGrams?: number
) {
  const schedules = await tx.machineSchedule.findMany({
    where: { order_id: orderId, status: { in: ["RESERVED", "PRINTING"] } },
    include: { filament: true },
  });
  for (const schedule of schedules) {
    if (schedule.filament) {
      await tx.filament.update({
        where: { id: schedule.filament.id },
        data: {
          reserved_grams: Math.max(
            0,
            Number(schedule.filament.reserved_grams) -
              Number(schedule.reserved_grams)
          ),
        },
      });
    }
    await recordWaste(tx, schedule, wastedGrams, "batal");
    await tx.machineSchedule.update({
      where: { id: schedule.id },
      data: { status: "CANCELLED", reserved_grams: 0 },
    });
  }
}

async function closeOrder(
  orderId: string,
  input: {
    customer_id?: string;
    statuses: readonly string[];
    reason: string | null;
    log: string;
    refused: string;
    wasted_grams?: number;
  }
) {
  // Uang yang masuk tanpa notifikasi harus tercatat dulu. Bila penyedianya
  // sedang tidak bisa dihubungi, pembayaran yang menyusul tetap dikembalikan.
  await syncOrderPayments(orderId).catch((err: unknown) =>
    console.error(`Pembayaran pesanan ${orderId} belum bisa diperiksa:`, err)
  );

  return serializable(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: {
        id: orderId,
        customer_id: input.customer_id,
        status: { in: [...input.statuses] as OrderStatus[] },
      },
      data: { status: "CANCELLED", reject_reason: input.reason },
    });
    if (count === 0) {
      const exists = await tx.order.count({
        where: { id: orderId, customer_id: input.customer_id },
      });
      throw exists
        ? new AppError(ERROR_CODES.INVALID_STATE, input.refused, 409)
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
    await tx.payment.updateMany({
      where: { order_id: orderId, status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    await releaseSchedules(tx, orderId, input.wasted_grams);
    await reconcileRefund(tx, orderId);

    const run = await tx.agentRun.findFirst({
      where: { order_id: orderId, status: { not: "FAILED" } },
      orderBy: { started_at: "desc" },
    });
    if (run?.status === "RUNNING" || run?.status === "AWAITING_APPROVAL") {
      await tx.agentRun.update({
        where: { id: run.id },
        data: { status: "REJECTED", finished_at: new Date() },
      });
    }
    // Agen yang masih berjalan menulis nomor langkahnya sendiri.
    if (run && run.status !== "RUNNING") {
      await appendNextCheckpointLog(run.id, input.log, undefined, tx);
    }
    return { order_id: orderId, status: "CANCELLED" as const };
  });
}

/**
 * Penjual menolak atau membatalkan pesanan. Alasannya terlihat oleh pembeli,
 * dan uang yang sudah masuk dicatat sebagai pengembalian.
 */
export function rejectOrder(
  orderId: string,
  input: { rejected_by: string; reason: string; wasted_grams?: number }
) {
  return closeOrder(orderId, {
    statuses: SELLER_CANCELLABLE_STATUSES,
    reason: input.reason,
    wasted_grams: input.wasted_grams,
    log: `Pesanan dibatalkan oleh ${input.rejected_by}. Alasan: ${input.reason}`,
    refused: "Pesanan ini sudah tidak bisa dibatalkan.",
  });
}

/** Pembeli membatalkan pesanannya sendiri sebelum membayar. */
export function cancelOwnOrder(orderId: string, customerId: string) {
  return closeOrder(orderId, {
    customer_id: customerId,
    statuses: BUYER_CANCELLABLE_STATUSES,
    reason: null,
    log: "Pesanan dibatalkan oleh pembeli.",
    refused:
      "Pesanan ini sudah dibayar atau selesai. Hubungi penjual untuk membatalkannya.",
  });
}
