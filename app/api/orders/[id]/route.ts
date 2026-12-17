import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireCustomerId, requireUser } from "@/lib/auth/current-user";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { getBuyerOrderDetail, getOrderDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "ID pesanan harus berupa UUID yang valid.",
          },
        },
        { status: 400 }
      );
    }

    const detail =
      user.role === "SELLER"
        ? await getOrderDetail(id)
        : await getBuyerOrderDetail(id, requireCustomerId(user));
    return NextResponse.json(detail);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
