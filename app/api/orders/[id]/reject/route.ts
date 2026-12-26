import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseBody, parseId } from "@/lib/api/parse";
import { requireSeller } from "@/lib/auth/current-user";
import { wastedGramsSchema } from "@/lib/critical-actions/record-waste";
import { toErrorResponse } from "@/lib/errors";
import { rejectOrder } from "@/lib/orders/reject-order";

export const runtime = "nodejs";

const rejectSchema = z.object({
  reason: z
    .string({ message: "Alasan penolakan wajib diisi." })
    .trim()
    .min(3, "Alasan penolakan wajib diisi.")
    .max(500, "Alasan paling panjang 500 karakter."),
  wasted_grams: wastedGramsSchema.optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireSeller();
    const id = parseId((await context.params).id);
    const input = await parseBody(request, rejectSchema);
    return NextResponse.json(
      await rejectOrder(id, { rejected_by: user.name, ...input })
    );
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
