import { NextRequest, NextResponse } from "next/server";
import { parseId } from "@/lib/api/parse";
import { requireCustomerId, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { syncOrderPayments } from "@/lib/payments/service";

export const runtime = "nodejs";

/** Cadangan bila notifikasi Midtrans terlambat atau tidak bisa menjangkau server. */
export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const order = await db.order.findFirst({
      where: {
        id: parseId((await context.params).id),
        ...(user.role === "SELLER"
          ? {}
          : { customer_id: requireCustomerId(user) }),
      },
      select: { id: true },
    });
    if (!order) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        "Pesanan tidak ditemukan.",
        404
      );
    }
    await syncOrderPayments(order.id);
    const { status } = await db.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { status: true },
    });
    return NextResponse.json({ status });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
