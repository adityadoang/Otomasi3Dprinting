import { NextRequest, NextResponse } from "next/server";
import { parseBody } from "@/lib/api/parse";
import { requireSeller } from "@/lib/auth/current-user";
import { toErrorResponse } from "@/lib/errors";
import {
  createPrinter,
  createPrinterSchema,
  listAllPrinters,
} from "@/lib/printers/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireSeller();
    const items = await listAllPrinters();
    return NextResponse.json({ items });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireSeller();
    const created = await createPrinter(
      await parseBody(request, createPrinterSchema)
    );
    return NextResponse.json(created, { status: 201 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
