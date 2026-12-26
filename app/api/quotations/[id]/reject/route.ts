import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/api/body";
import { rejectQuotationTx } from "@/lib/critical-actions/reject-quotation";
import { requireSeller } from "@/lib/auth/current-user";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";

const uuidSchema = z.string().uuid();

const rejectSchema = z.object({
  reason: z.string().trim().min(3, "Alasan penolakan wajib diisi.").max(500),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireSeller();
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "ID quotation harus berupa UUID yang valid.",
          },
        },
        { status: 400 }
      );
    }

    const rawBody: unknown = await readJson(request);
    const parsed = rejectSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Alasan penolakan wajib diisi.",
            details: { issues: parsed.error.flatten() },
          },
        },
        { status: 400 }
      );
    }

    const result = await rejectQuotationTx(id, {
      rejected_by: user.name,
      reason: parsed.data.reason,
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
