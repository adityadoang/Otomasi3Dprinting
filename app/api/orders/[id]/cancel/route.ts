import { NextRequest, NextResponse } from "next/server";
import { parseId } from "@/lib/api/parse";
import { requireCustomerId, requireUser } from "@/lib/auth/current-user";
import { toErrorResponse } from "@/lib/errors";
import { cancelOwnOrder } from "@/lib/orders/reject-order";

export const runtime = "nodejs";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const customerId = requireCustomerId(await requireUser());
    const id = parseId((await context.params).id);
    return NextResponse.json(await cancelOwnOrder(id, customerId));
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
