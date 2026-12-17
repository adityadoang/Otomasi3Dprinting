import { NextRequest, NextResponse } from "next/server";
import { parseBody, parseId } from "@/lib/api/parse";
import { requireSeller } from "@/lib/auth/current-user";
import { toErrorResponse } from "@/lib/errors";
import {
  deletePrinter,
  updatePrinter,
  updatePrinterSchema,
} from "@/lib/printers/service";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireSeller();
    const id = parseId((await context.params).id);
    const updated = await updatePrinter(
      id,
      await parseBody(request, updatePrinterSchema)
    );
    return NextResponse.json(updated);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireSeller();
    const id = parseId((await context.params).id);
    await deletePrinter(id);
    return NextResponse.json({ status: "ok" });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
