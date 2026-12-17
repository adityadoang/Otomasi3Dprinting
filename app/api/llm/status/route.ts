import { NextResponse } from "next/server";
import { getServerLlmStatus } from "@/lib/agent/config";
import { requireSeller } from "@/lib/auth/current-user";
import { toErrorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireSeller();
    return NextResponse.json(getServerLlmStatus());
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
