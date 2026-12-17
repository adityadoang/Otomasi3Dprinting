import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSeller } from "@/lib/auth/current-user";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { getAgentRunDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ runId: string }> }
) {
  try {
    await requireSeller();
    const { runId } = await context.params;
    if (!uuidSchema.safeParse(runId).success) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "ID run harus berupa UUID yang valid.",
          },
        },
        { status: 400 }
      );
    }

    const detail = await getAgentRunDetail(runId);
    return NextResponse.json(detail);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
