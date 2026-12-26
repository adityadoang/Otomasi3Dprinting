import { NextRequest, NextResponse } from "next/server";
import { parseBody } from "@/lib/api/parse";
import { requireSeller, requireUser } from "@/lib/auth/current-user";
import { toErrorResponse } from "@/lib/errors";
import { addFilament, newFilamentSchema } from "@/lib/inventory/filaments";
import { listFilamentOptions, listFilaments } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const items =
      user.role === "SELLER"
        ? await listFilaments()
        : await listFilamentOptions();
    return NextResponse.json({ items });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireSeller();
    const created = await addFilament(
      await parseBody(request, newFilamentSchema)
    );
    return NextResponse.json(created, { status: 201 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
