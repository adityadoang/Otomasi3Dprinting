import type { Prisma } from "@prisma/client";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { paidTotal, reconcileRefund } from "@/lib/payments/balance";
import { computeFinalPrice } from "@/lib/quotations/compute-quote";
import { serializable } from "@/lib/transaction";
import { addMinutes } from "@/lib/utils/time";

function invalid(message: string) {
  return new AppError(ERROR_CODES.INVALID_STATE, message, 409);
}

async function loadOrder(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: {
      payments: true,
      refund: true,
      quotations: {
        where: { status: "SENT_READY" },
        include: { schedule: { include: { printer: true, filament: true } } },
      },
    },
  });
  if (!order) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Pesanan tidak ditemukan.", 404);
  }
  return { order, quotation: order.quotations[0] };
}

async function hasSlotConflict(
  tx: Prisma.TransactionClient,
  schedule: { id: string; printer_id: string },
  window: { starts_at: Date; ends_at: Date }
) {
  const blocked = await tx.machineSchedule.count({
    where: {
      id: { not: schedule.id },
      printer_id: schedule.printer_id,
      status: { not: "CANCELLED" },
      starts_at: { lt: window.ends_at },
      ends_at: { gt: window.starts_at },
    },
  });
  return blocked > 0;
}

export async function startPrinting(
  orderId: string,
  options?: { estimated_minutes?: number }
) {
  return serializable(async (tx) => {
    const { order, quotation } = await loadOrder(tx, orderId);
    const schedule = quotation?.schedule;
    if (order.status !== "CONFIRMED" || !schedule) {
      throw invalid("Pesanan belum dibayar atau belum punya jadwal.");
    }
    const running = await tx.machineSchedule.count({
      where: { printer_id: schedule.printer_id, status: "PRINTING" },
    });
    if (running > 0) {
      throw invalid(
        `${schedule.printer.name} masih mencetak pesanan lain. Selesaikan dulu pesanan itu.`
      );
    }
    const now = new Date();
    const estimated = options?.estimated_minutes;
    const hasEstimated =
      estimated !== undefined && Number.isInteger(estimated) && estimated > 0;
    const nextEnd = hasEstimated ? addMinutes(now, estimated) : null;
    const conflict = nextEnd
      ? await hasSlotConflict(tx, schedule, { starts_at: now, ends_at: nextEnd })
      : true;

    await tx.machineSchedule.update({
      where: { id: schedule.id },
      data: {
        status: "PRINTING",
        actual_start: now,
        ...(hasEstimated ? { seller_estimated_minutes: estimated } : {}),
        ...(nextEnd && !conflict ? { ends_at: nextEnd } : {}),
      },
    });
    await tx.order.update({
      where: { id: order.id },
      data: { status: "PRINTING" },
    });
  });
}

export async function setPrintDuration(
  orderId: string,
  estimatedMinutes: number
) {
  if (!Number.isInteger(estimatedMinutes) || estimatedMinutes <= 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Isi perkiraan lama cetak dalam menit.",
      400
    );
  }
  return serializable(async (tx) => {
    const { order, quotation } = await loadOrder(tx, orderId);
    const schedule = quotation?.schedule;
    if (order.status !== "PRINTING" || !schedule) {
      throw invalid("Pesanan ini tidak sedang dicetak.");
    }
    const start = schedule.actual_start ?? schedule.starts_at;
    const nextEnd = addMinutes(start, estimatedMinutes);
    const conflict = await hasSlotConflict(tx, schedule, {
      starts_at: start,
      ends_at: nextEnd,
    });
    await tx.machineSchedule.update({
      where: { id: schedule.id },
      data: {
        seller_estimated_minutes: estimatedMinutes,
        ...(!conflict ? { ends_at: nextEnd } : {}),
      },
    });
  });
}

export async function finishPrinting(
  orderId: string,
  actual: {
    filament_grams: number;
    print_minutes: number;
    setup_fee_idr?: number;
  }
) {
  return serializable(async (tx) => {
    const { order, quotation } = await loadOrder(tx, orderId);
    const schedule = quotation?.schedule;
    if (order.status !== "PRINTING" || !schedule) {
      throw invalid("Pesanan ini tidak sedang dicetak.");
    }
    const finalPrice = await computeFinalPrice(
      quotation,
      order.post_processing,
      actual
    );

    if (schedule.filament) {
      const otherReserved = Math.max(
        0,
        Number(schedule.filament.reserved_grams) -
          Number(schedule.reserved_grams)
      );
      await tx.filament.update({
        where: { id: schedule.filament.id },
        data: {
          reserved_grams: otherReserved,
          // Catatan stok bisa meleset dari gulungan asli, tetapi tidak boleh minus.
          stock_grams: Math.max(
            otherReserved,
            Number(schedule.filament.stock_grams) - actual.filament_grams
          ),
        },
      });
    }

    const now = new Date();
    const actualWindow = {
      starts_at: schedule.actual_start ?? schedule.starts_at,
      ends_at: now,
    };
    // Sisa slot dilepas untuk pesanan berikutnya, selama tidak menimpa jadwal lain.
    const blocked = await tx.machineSchedule.count({
      where: {
        id: { not: schedule.id },
        printer_id: schedule.printer_id,
        status: { not: "CANCELLED" },
        starts_at: { lt: actualWindow.ends_at },
        ends_at: { gt: actualWindow.starts_at },
      },
    });
    await tx.machineSchedule.update({
      where: { id: schedule.id },
      data: {
        status: "DONE",
        actual_end: now,
        reserved_grams: 0,
        ...(blocked === 0 ? actualWindow : {}),
      },
    });
    await tx.quotation.update({
      where: { id: quotation.id },
      data: {
        final_filament_grams: actual.filament_grams,
        final_print_minutes: actual.print_minutes,
        final_price_idr: finalPrice,
      },
    });
    await tx.order.update({
      where: { id: order.id },
      data: { status: "READY" },
    });
    await reconcileRefund(tx, order.id);
    return { final_price_idr: finalPrice };
  });
}

export async function handOverOrder(orderId: string) {
  return serializable(async (tx) => {
    const { order, quotation } = await loadOrder(tx, orderId);
    if (order.status !== "READY" || quotation?.final_price_idr == null) {
      throw invalid("Pesanan ini belum siap diambil.");
    }
    if (paidTotal(order.payments) < quotation.final_price_idr) {
      throw invalid("Sisa tagihan belum dibayar.");
    }
    await tx.order.update({
      where: { id: order.id },
      data: { status: "COMPLETED", completed_at: new Date() },
    });
  });
}

export async function markRefundSent(orderId: string) {
  return serializable(async (tx) => {
    const { order } = await loadOrder(tx, orderId);
    if (order.refund?.status !== "APPROVED") {
      throw invalid("Pengembalian ini belum disetujui pembeli.");
    }
    await tx.refund.update({
      where: { id: order.refund.id },
      data: { status: "SENT", sent_at: new Date() },
    });
  });
}
