import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, parseId } from "@/lib/api/parse";
import { requireCustomerId, requireUser } from "@/lib/auth/current-user";
import { toErrorResponse } from "@/lib/errors";
import { createCheckout } from "@/lib/payments/service";

export const runtime = "nodejs";

const checkoutSchema = z.object({
  option: z.enum(["DOWN_PAYMENT", "FULL", "BALANCE"]),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { option } = await parseBody(request, checkoutSchema);
    const checkout = await createCheckout({
      orderId: parseId((await context.params).id),
      customerId: requireCustomerId(user),
      option,
      origin: request.nextUrl.origin,
    });
    return NextResponse.json(checkout, { status: 201 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
