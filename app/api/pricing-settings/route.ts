import { NextRequest, NextResponse } from "next/server";
import { parseBody } from "@/lib/api/parse";
import { requireSeller } from "@/lib/auth/current-user";
import { toErrorResponse } from "@/lib/errors";
import {
  pricingSettingsSchema,
  savePricingSettings,
} from "@/lib/pricing/settings";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await requireSeller();
    const input = await parseBody(request, pricingSettingsSchema);
    return NextResponse.json(await savePricingSettings(input));
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
