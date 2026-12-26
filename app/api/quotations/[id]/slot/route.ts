import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseId } from "@/lib/api/parse";
import { requireSeller } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { modelBox } from "@/lib/printers/fit";
import { findSlotConflict } from "@/lib/scheduling/slot-conflict";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  printer_id: z.string().uuid(),
  start: z.string().datetime({ offset: true }),
});

/** Memeriksa satu jam mulai tanpa menyimpan apa pun. */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireSeller();
    const id = parseId((await context.params).id);
    const query = querySchema.safeParse(
      Object.fromEntries(request.nextUrl.searchParams)
    );
    if (!query.success) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Mesin atau jam mulai tidak valid.",
        400
      );
    }
    const quotation = await db.quotation.findUnique({
      where: { id },
      include: { order: { include: { model_file: true } } },
    });
    if (!quotation) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        "Penawaran tidak ditemukan.",
        404
      );
    }
    const conflict = await findSlotConflict(db, {
      printer_id: query.data.printer_id,
      start: new Date(query.data.start),
      duration_minutes: quotation.max_print_minutes,
      material_code: quotation.material_code,
      deadline: quotation.order.deadline,
      box: modelBox(quotation.order.model_file?.geometry_metadata),
    });
    return NextResponse.json({ conflict });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
