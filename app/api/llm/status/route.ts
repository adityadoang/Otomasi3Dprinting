import { NextResponse } from "next/server";
import { getServerLlmStatus } from "@/lib/agent/config";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getServerLlmStatus());
}
