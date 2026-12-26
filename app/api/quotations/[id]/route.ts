import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/api/body";
import { requireSeller } from "@/lib/auth/current-user";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { getQuotationDetail } from "@/lib/queries";
import { editPendingQuotation } from "@/lib/quotations/edit-quotation";
import { priceComponentsSchema } from "@/lib/quotations/price-components";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchQuotationSchema = z
  .object({
    max_price_idr: z.number().int().min(1000, "Harga minimal Rp1.000.").optional(),
    printer_id: z.string().uuid("ID printer tidak valid.").optional(),
    proposed_start: z.string().datetime({ offset: true }).optional(),
    price_components: priceComponentsSchema.optional(),
  })
  .refine(
    (val) =>
      val.max_price_idr !== undefined ||
      val.printer_id !== undefined ||
      val.proposed_start !== undefined ||
      val.price_components !== undefined,
    { message: "Minimal satu field harus diubah." }
  );

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireSeller();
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

    const detail = await getQuotationDetail(id);
    return NextResponse.json(detail);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireSeller();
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
    const parsed = patchQuotationSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Data perubahan quotation tidak valid.",
            details: { issues: parsed.error.flatten() },
          },
        },
        { status: 400 }
      );
    }

    const updated = await editPendingQuotation(id, parsed.data);
    return NextResponse.json(updated);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
