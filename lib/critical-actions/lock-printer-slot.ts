import { Prisma } from "@prisma/client";
import { AppError, ERROR_CODES } from "@/lib/errors";

function isExclusionViolation(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return true;
    }
    const meta = err.meta as Record<string, unknown> | undefined;
    const message = typeof err.message === "string" ? err.message : "";
    if (
      message.includes("no_overlapping_printer_slots") ||
      meta?.code === "23P01"
    ) {
      return true;
    }
  }
  if (err instanceof Error && err.message.includes("no_overlapping_printer_slots")) {
    return true;
  }
  return false;
}

type Slot = { printer_id: string; start: Date; end: Date };

export async function assertSlotFree(tx: Prisma.TransactionClient, slot: Slot) {
  const conflicting = await tx.machineSchedule.findFirst({
    where: {
      printer_id: slot.printer_id,
      status: { not: "CANCELLED" },
      starts_at: { lt: slot.end },
      ends_at: { gt: slot.start },
    },
    include: { printer: true },
  });

  if (conflicting) {
    throw new AppError(
      ERROR_CODES.SLOT_CONFLICT,
      `Slot mesin ${conflicting.printer.name} bertabrakan dengan jadwal lain.`,
      409,
      { conflicting_schedule_id: conflicting.id }
    );
  }
}

export async function lockPrinterSlot(
  tx: Prisma.TransactionClient,
  slot: Slot,
  data: {
    order_id: string;
    quotation_id: string;
    filament_id: string;
    reserved_grams: number;
  }
) {
  await assertSlotFree(tx, slot);
  try {
    return await tx.machineSchedule.create({
      data: {
        ...data,
        printer_id: slot.printer_id,
        starts_at: slot.start,
        ends_at: slot.end,
        status: "RESERVED",
      },
    });
  } catch (err: unknown) {
    if (isExclusionViolation(err)) {
      throw new AppError(
        ERROR_CODES.SLOT_CONFLICT,
        "Slot mesin bertabrakan dengan jadwal lain.",
        409
      );
    }
    throw err;
  }
}
