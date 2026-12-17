import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, parseId } from "@/lib/api/parse";
import { requireCustomerId, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";

export const runtime = "nodejs";

const approveSchema = z.object({
  bank_name: z.string().trim().min(2, "Isi nama bank atau dompet digital.").max(50),
  account_no: z
    .string()
    .trim()
    .max(50)
    .regex(/^[\d\s-]{6,}$/, "Nomor rekening hanya berisi angka."),
  holder_name: z.string().trim().min(2, "Isi nama pemilik rekening.").max(100),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const orderId = parseId((await context.params).id);
    const destination = await parseBody(request, approveSchema);
    const { count } = await db.refund.updateMany({
      where: {
        order_id: orderId,
        status: "AWAITING_BUYER",
        order: { customer_id: requireCustomerId(user) },
      },
      data: { ...destination, status: "APPROVED", approved_at: new Date() },
    });
    if (count === 0) {
      throw new AppError(
        ERROR_CODES.INVALID_STATE,
        "Tidak ada pengembalian yang menunggu persetujuanmu.",
        409
      );
    }
    return NextResponse.json({ status: "ok" });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
