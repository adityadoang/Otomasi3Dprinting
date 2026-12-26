import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, parseId } from "@/lib/api/parse";
import { requireSeller } from "@/lib/auth/current-user";
import {
  finishPrinting,
  handOverOrder,
  markRefundSent,
  setPrintDuration,
  startPrinting,
} from "@/lib/critical-actions/production";
import { wastedGramsSchema } from "@/lib/critical-actions/record-waste";
import {
  moveToAnotherPrinter,
  schedulePaidOrder,
} from "@/lib/critical-actions/schedule-order";
import { toErrorResponse } from "@/lib/errors";

export const runtime = "nodejs";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("schedule") }),
  z.object({
    action: z.literal("move"),
    wasted_grams: wastedGramsSchema.optional(),
  }),
  z.object({
    action: z.literal("start"),
    estimated_minutes: z.number().int().positive().max(100_000).optional(),
  }),
  z.object({
    action: z.literal("set_duration"),
    estimated_minutes: z
      .number()
      .int()
      .positive("Isi perkiraan lama cetak dalam menit.")
      .max(100_000),
  }),
  z.object({
    action: z.literal("finish"),
    filament_grams: z
      .number()
      .positive("Isi berat filamen yang terpakai.")
      .max(100_000),
    print_minutes: z
      .number()
      .int()
      .positive("Isi lama cetak dalam menit.")
      .max(100_000),
    setup_fee_idr: z
      .number()
      .int("Biaya persiapan harus bilangan bulat.")
      .min(0, "Biaya persiapan minimal Rp0.")
      .optional(),
  }),
  z.object({ action: z.literal("hand_over") }),
  z.object({
    action: z.literal("refund_sent"),
    amount_idr: z.number().int().positive(),
  }),
]);

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireSeller();
    const orderId = parseId((await context.params).id);
    const body = await parseBody(request, actionSchema);
    switch (body.action) {
      case "schedule":
        await schedulePaidOrder(orderId);
        break;
      case "move":
        await moveToAnotherPrinter(orderId, body.wasted_grams);
        break;
      case "start":
        await startPrinting(orderId, {
          estimated_minutes: body.estimated_minutes,
        });
        break;
      case "set_duration":
        await setPrintDuration(orderId, body.estimated_minutes);
        break;
      case "finish":
        await finishPrinting(orderId, body);
        break;
      case "hand_over":
        await handOverOrder(orderId);
        break;
      case "refund_sent":
        await markRefundSent(orderId, body.amount_idr);
        break;
    }
    return NextResponse.json({ status: "ok" });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
