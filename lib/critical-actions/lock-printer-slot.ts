import { Prisma, type Quotation } from "@prisma/client";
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

export async function lockPrinterSlot(
  tx: Prisma.TransactionClient,
  quotation: Quotation
) {
  if (
    !quotation.printer_id ||
    !quotation.proposed_start ||
    !quotation.proposed_end
  ) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Printer dan rentang waktu jadwal harus ditentukan sebelum menyetujui quotation.",
      400
    );
  }

  const conflicting = await tx.machineSchedule.findFirst({
    where: {
      printer_id: quotation.printer_id,
      status: { not: "CANCELLED" },
      starts_at: { lt: quotation.proposed_end },
      ends_at: { gt: quotation.proposed_start },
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

  try {
    return await tx.machineSchedule.create({
      data: {
        printer_id: quotation.printer_id,
        order_id: quotation.order_id,
        quotation_id: quotation.id,
        starts_at: quotation.proposed_start,
        ends_at: quotation.proposed_end,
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
