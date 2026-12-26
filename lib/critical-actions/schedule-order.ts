import type { Prisma, Quotation } from "@prisma/client";
import { AppError, ERROR_CODES } from "@/lib/errors";
import type { BoundingBoxMm } from "@/lib/geometry/types";
import { modelBox } from "@/lib/printers/fit";
import { busySlotWhere } from "@/lib/scheduling/busy";
import { findFreeSlots } from "@/lib/scheduling/find-slots";
import { serializable } from "@/lib/transaction";
import { addMinutes } from "@/lib/utils/time";
import { isExclusionViolation, lockPrinterSlot } from "./lock-printer-slot";
import { recordWaste } from "./record-waste";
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
      where: busySlotWhere({ printer_id, start: proposed_start, end }),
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

/**
 * Memindahkan pesanan ke mesin lain yang paling cepat kosong, misalnya karena
 * mesinnya rusak. Cetakan yang sedang berjalan diulang dari awal, dan filamen
 * yang telanjur terpakai dikurangi dari stok.
 */
export async function moveToAnotherPrinter(
  orderId: string,
  wastedGrams?: number
) {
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
    const schedule = quotation?.schedule;
    if (
      !order ||
      !schedule ||
      !["CONFIRMED", "PRINTING"].includes(order.status)
    ) {
      throw new AppError(
        ERROR_CODES.INVALID_STATE,
        "Hanya pesanan yang sudah terjadwal yang bisa dipindah.",
        409
      );
    }
    await recordWaste(tx, schedule, wastedGrams, "ulang");
    const { slots } = await findFreeSlots(tx, {
      material_code: quotation.material_code,
      duration_minutes: quotation.max_print_minutes,
      earliest_start: new Date(),
      box: modelBox(order.model_file?.geometry_metadata),
    });
    const slot = slots.find((s) => s.printer_id !== schedule.printer_id);
    if (!slot) {
      throw new AppError(
        ERROR_CODES.SLOT_CONFLICT,
        "Tidak ada mesin lain yang siap untuk bahan dan ukuran model ini. Tunggu mesinnya siap lagi, atau batalkan pesanan dan kembalikan uangnya.",
        409
      );
    }
    try {
      await tx.machineSchedule.update({
        where: { id: schedule.id },
        data: {
          printer_id: slot.printer_id,
          starts_at: slot.start,
          ends_at: slot.end,
          status: "RESERVED",
          actual_start: null,
          seller_estimated_minutes: null,
        },
      });
    } catch (err: unknown) {
      if (isExclusionViolation(err)) {
        throw new AppError(
          ERROR_CODES.SLOT_CONFLICT,
          "Slot mesin bertabrakan dengan jadwal lain. Coba lagi.",
          409
        );
      }
      throw err;
    }
    await tx.quotation.update({
      where: { id: quotation.id },
      data: { printer_id: slot.printer_id },
    });
    await tx.order.update({
      where: { id: order.id },
      data: { status: "CONFIRMED" },
    });
    return slot;
  });
}
