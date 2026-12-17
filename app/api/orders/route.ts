import type { OrderStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { createOrder } from "@/lib/orders/create-order";
import { listOrders } from "@/lib/queries";

export const dynamic = "force-dynamic";

const orderStatusSchema = z.enum([
  "DRAFT",
  "PROCESSING",
  "AWAITING_APPROVAL",
  "CONFIRMED",
  "COMPLETED",
  "NEEDS_REVISION",
  "CANCELLED",
]);

const createOrderSchema = z.object({
  customer_id: z.string().uuid("Pelanggan tidak valid."),
  model_file_id: z.string().uuid("ID file model tidak valid.").nullable().optional(),
  material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]),
  color_name: z.string().min(1, "Warna wajib diisi.").max(50),
  quantity: z.number().int().min(1, "Jumlah minimal 1.").max(500),
  post_processing: z
    .enum(["NONE", "BASIC_SANDING", "PAINTING", "ASSEMBLY"])
    .default("NONE"),
  deadline: z.string().datetime({ offset: true }),
  notes: z.string().max(2000).nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const statusParam = request.nextUrl.searchParams.get("status");
    let statusFilter: OrderStatus | undefined;

    if (statusParam && statusParam !== "ALL") {
      const parsed = orderStatusSchema.safeParse(statusParam);
      if (!parsed.success) {
        return NextResponse.json(
          {
            error: {
              code: ERROR_CODES.VALIDATION_ERROR,
              message: "Parameter filter status tidak valid.",
            },
          },
          { status: 400 }
        );
      }
      statusFilter = parsed.data;
    }

    const result = await listOrders(statusFilter);
    return NextResponse.json(result);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = createOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Data pesanan tidak valid.",
            details: { issues: parsed.error.flatten() },
          },
        },
        { status: 400 }
      );
    }

    const created = await createOrder(parsed.data);
    return NextResponse.json(created, { status: 201 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
