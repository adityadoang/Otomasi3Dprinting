import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/api/body";
import { approveQuotationTx } from "@/lib/critical-actions/approve-quotation";
import { requireSeller } from "@/lib/auth/current-user";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";

const uuidSchema = z.string().uuid();

const approveSchema = z.object({
  note: z.string().trim().max(500).optional(),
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
    const parsed = approveSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Data persetujuan tidak valid.",
            details: { issues: parsed.error.flatten() },
          },
        },
        { status: 400 }
      );
    }

    const result = await approveQuotationTx(id, {
      approved_by: user.name,
      note: parsed.data.note,
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
