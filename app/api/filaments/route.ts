import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { listFilaments } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const items = await listFilaments();
    return NextResponse.json({ items });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
