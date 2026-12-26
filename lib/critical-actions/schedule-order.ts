import type { Prisma, Quotation } from "@prisma/client";
import { AppError, ERROR_CODES } from "@/lib/errors";
import type { BoundingBoxMm } from "@/lib/geometry/types";
import { modelBox } from "@/lib/printers/fit";
import { findFreeSlots } from "@/lib/scheduling/find-slots";
import { serializable } from "@/lib/transaction";
import { addMinutes } from "@/lib/utils/time";
import { lockPrinterSlot } from "./lock-printer-slot";
import { reserveFilamentStock } from "./reserve-filament-stock";

async function pickSlot(
  tx: Prisma.TransactionClient,
  quotation: Quotation,
  now: Date,
  box: BoundingBoxMm | null
) {
  const { printer_id, proposed_start, max_print_minutes } = quotation;
  if (printer_id && proposed_start && proposed_start >= now) {
    const end = addMinutes(proposed_start, max_print_minutes);
    const busy = await tx.machineSchedule.count({
      where: {
        printer_id,
        status: { not: "CANCELLED" },
        starts_at: { lt: end },
        ends_at: { gt: proposed_start },
      },
    });
    const active = await tx.printer.count({
      where: { id: printer_id, status: "ACTIVE" },
    });
    if (!busy && active) {
      return { printer_id, start: proposed_start, end };
    }
  }
  // Uang sudah masuk, jadi slot tercepat dipakai walau lewat dari tanggal pembeli.
  const { slots } = await findFreeSlots(tx, {
    material_code: quotation.material_code,
    duration_minutes: max_print_minutes,
    earliest_start: now,
    box,
  });
  if (!slots[0]) {
    throw new AppError(
      ERROR_CODES.SLOT_CONFLICT,
      "Belum ada mesin aktif untuk bahan ini.",
      409
    );
  }
  return slots[0];
}

/** Memesan mesin dan stok untuk pesanan yang sudah dibayar. Aman dipanggil ulang. */
export async function schedulePaidOrder(orderId: string) {
  return serializable(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        model_file: true,
        quotations: {
          where: { status: "SENT_READY" },
          include: { schedule: true },
        },
      },
    });
    const quotation = order?.quotations[0];
    if (order?.status !== "CONFIRMED" || !quotation) {
      throw new AppError(
        ERROR_CODES.INVALID_STATE,
        "Hanya pesanan yang sudah dibayar yang bisa dijadwalkan.",
        409
      );
    }
    if (quotation.schedule) {
      return quotation.schedule;
    }

    const slot = await pickSlot(
      tx,
      quotation,
      new Date(),
      modelBox(order.model_file?.geometry_metadata)
    );
    const stock = await reserveFilamentStock(tx, {
      material_code: quotation.material_code,
      color_name: quotation.color_name,
      grams: Number(quotation.max_filament_grams),
    });
    const schedule = await lockPrinterSlot(tx, slot, {
      order_id: order.id,
      quotation_id: quotation.id,
      filament_id: stock.filamentId,
      reserved_grams: stock.reservedGrams,
    });
    await tx.quotation.update({
      where: { id: quotation.id },
      data: { printer_id: slot.printer_id },
    });
    return schedule;
  });
}
