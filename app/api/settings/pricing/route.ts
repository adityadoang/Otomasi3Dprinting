import { NextRequest, NextResponse } from "next/server";
import { parseBody } from "@/lib/api/parse";
import { requireSeller } from "@/lib/auth/current-user";
import { toErrorResponse } from "@/lib/errors";
import {
  loadPricingSettings,
  pricingSettingsSchema,
  savePricingSettings,
} from "@/lib/pricing/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireSeller();
    return NextResponse.json(await loadPricingSettings());
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireSeller();
    const body = await parseBody(request, pricingSettingsSchema);
    const updated = await savePricingSettings(body);
    return NextResponse.json(updated);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
