import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, parseId } from "@/lib/api/parse";
import { requireCustomerId, requireUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { isDemoModeEnabled } from "@/lib/env";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { applyPaymentResult } from "@/lib/payments/service";

export const runtime = "nodejs";

const simulateSchema = z.object({ result: z.enum(["PAID", "FAILED"]) });

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { result } = await parseBody(request, simulateSchema);
    const payment = await db.payment.findFirst({
      where: {
        id: parseId((await context.params).id),
        provider: "simulation",
        order: { customer_id: requireCustomerId(user) },
      },
    });
    if (!payment || !isDemoModeEnabled()) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        "Tagihan tidak ditemukan.",
        404
      );
    }
    if (payment.status !== "PENDING" || payment.expires_at < new Date()) {
      throw new AppError(
        ERROR_CODES.INVALID_STATE,
        "Tagihan ini sudah tidak berlaku.",
        409
      );
    }
    await applyPaymentResult(payment.id, result, "simulasi");
    return NextResponse.json({ order_id: payment.order_id });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
