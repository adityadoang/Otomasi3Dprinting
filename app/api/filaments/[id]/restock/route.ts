import { NextRequest, NextResponse } from "next/server";
import { parseBody, parseId } from "@/lib/api/parse";
import { requireSeller } from "@/lib/auth/current-user";
import { toErrorResponse } from "@/lib/errors";
import { restockFilament, restockSchema } from "@/lib/inventory/filaments";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireSeller();
    const id = parseId((await context.params).id);
    await restockFilament(id, await parseBody(request, restockSchema));
    return NextResponse.json({ status: "ok" });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
