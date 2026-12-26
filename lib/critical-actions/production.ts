import type { Prisma } from "@prisma/client";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { paidTotal, reconcileRefund } from "@/lib/payments/balance";
import { fitsPrinter, modelBox } from "@/lib/printers/fit";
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
      model_file: { select: { geometry_metadata: true } },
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

type Window = { starts_at: Date; ends_at: Date };

/**
 * Rentang yang bisa disimpan tanpa menimpa jadwal lain. Akhirnya dipotong di
 * awal jadwal berikutnya; kosong bila awalnya pun sudah terpakai.
 */
async function fitWindow(
  tx: Prisma.TransactionClient,
  schedule: { id: string; printer_id: string },
  window: Window
): Promise<Partial<Window>> {
  const next = await tx.machineSchedule.findFirst({
    where: {
      id: { not: schedule.id },
      printer_id: schedule.printer_id,
      status: { not: "CANCELLED" },
      starts_at: { lt: window.ends_at },
      ends_at: { gt: window.starts_at },
    },
    orderBy: { starts_at: "asc" },
  });
  if (!next) {
    return window;
  }
  return next.starts_at > window.starts_at
    ? { ...window, ends_at: next.starts_at }
    : {};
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
    if (schedule.printer.status !== "ACTIVE") {
      throw invalid(
        `${schedule.printer.name} sedang tidak siap. Pindahkan pesanan ini ke mesin lain.`
      );
    }
    if (
      !schedule.printer.supported_materials.includes(quotation.material_code) ||
      !fitsPrinter(
        modelBox(order.model_file?.geometry_metadata),
        schedule.printer.build_volume_mm
      )
    ) {
      throw invalid(
        `${schedule.printer.name} tidak lagi cocok untuk bahan atau ukuran pesanan ini. Pindahkan ke mesin lain.`
      );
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
    const ends_at = addMinutes(
      now,
      estimated ?? quotation.max_print_minutes
    );
    const early = now < schedule.starts_at;
    const window = await fitWindow(tx, schedule, {
      starts_at: early ? now : schedule.starts_at,
      ends_at,
    });
    if (early && window.ends_at?.getTime() !== ends_at.getTime()) {
      throw invalid(
        `${schedule.printer.name} sudah dipesan pesanan lain sebelum cetakan ini selesai. Mulai sesuai jadwalnya, atau pindahkan ke mesin lain.`
      );
    }

    await tx.machineSchedule.update({
      where: { id: schedule.id },
      data: {
        status: "PRINTING",
        actual_start: now,
        seller_estimated_minutes: estimated,
        ...window,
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
    const window = await fitWindow(tx, schedule, {
      starts_at: start,
      ends_at: addMinutes(start, estimatedMinutes),
    });
    await tx.machineSchedule.update({
      where: { id: schedule.id },
      data: {
        seller_estimated_minutes: estimatedMinutes,
        ...window,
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
    // Sisa slot dilepas untuk pesanan berikutnya.
    const window = await fitWindow(tx, schedule, {
      starts_at: schedule.actual_start ?? schedule.starts_at,
      ends_at: now,
    });
    await tx.machineSchedule.update({
      where: { id: schedule.id },
      data: {
        status: "DONE",
        actual_end: now,
        reserved_grams: 0,
        ...window,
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

export async function markRefundSent(orderId: string, amountIdr: number) {
  return serializable(async (tx) => {
    const { order } = await loadOrder(tx, orderId);
    if (order.refund?.status !== "APPROVED") {
      throw invalid("Pengembalian ini belum disetujui pembeli.");
    }
    // Jumlahnya bisa bertambah bila ada pembayaran yang menyusul.
    if (order.refund.amount_idr !== amountIdr) {
      throw invalid(
        "Jumlah kembaliannya baru berubah. Muat ulang, lalu transfer jumlah yang baru."
      );
    }
    await tx.refund.update({
      where: { id: order.refund.id },
      data: { status: "SENT", sent_at: new Date() },
    });
  });
}
