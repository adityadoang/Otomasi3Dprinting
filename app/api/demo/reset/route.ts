import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseBody } from "@/lib/api/parse";
import { RESET_CONFIRMATION } from "@/lib/demo/confirmation";
import { triggerDemoReset } from "@/lib/demo/run-demo-scenario";
import { requireSeller } from "@/lib/auth/current-user";
import { isDemoModeEnabled } from "@/lib/env";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";

export const dynamic = "force-dynamic";

const resetSchema = z.object({ confirmation: z.literal(RESET_CONFIRMATION) });

// Dua reset bersamaan saling menghapus data yang sedang diisi.
let resetting = false;

export async function POST(request: NextRequest) {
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
    await parseBody(request, resetSchema);
    if (resetting) {
      throw new AppError(
        ERROR_CODES.INVALID_STATE,
        "Data sedang dikembalikan oleh orang lain. Tunggu sebentar.",
        409
      );
    }
    resetting = true;
    try {
      return NextResponse.json(await triggerDemoReset());
    } finally {
      resetting = false;
    }
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
