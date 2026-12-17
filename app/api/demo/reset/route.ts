import { NextResponse } from "next/server";
import { triggerDemoReset } from "@/lib/demo/run-demo-scenario";
import { requireSeller } from "@/lib/auth/current-user";
import { isDemoModeEnabled } from "@/lib/env";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function POST() {
  if (!isDemoModeEnabled()) {
    return NextResponse.json(
      {
        error: {
          code: ERROR_CODES.NOT_FOUND,
          message: "Mode demo dinonaktifkan.",
        },
      },
      { status: 404 }
    );
  }

  try {
    await requireSeller();
    const result = await triggerDemoReset();
    return NextResponse.json(result);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
