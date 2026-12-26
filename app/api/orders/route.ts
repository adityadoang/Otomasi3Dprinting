import type { OrderStatus } from "@prisma/client";
import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runAgent } from "@/lib/agent/orchestrator";
import { startAgentForBuyer } from "@/lib/agent/start-order-agent";
import { readJson } from "@/lib/api/body";
import { requireCustomerId, requireUser } from "@/lib/auth/current-user";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { assertCanUseModelFile } from "@/lib/files/access";
import { createOrder } from "@/lib/orders/create-order";
import { listOrders } from "@/lib/queries";
import { assertRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
// Agen berjalan lewat after(), jadi durasinya ikut dihitung di sini.
export const maxDuration = 300;

const orderStatusSchema = z.enum([
  "DRAFT",
  "PROCESSING",
  "AWAITING_APPROVAL",
  "AWAITING_PAYMENT",
  "CONFIRMED",
  "PRINTING",
  "READY",
  "COMPLETED",
  "NEEDS_REVISION",
  "CANCELLED",
]);

const createOrderSchema = z.object({
  customer_id: z.string().uuid("Pelanggan tidak valid.").optional(),
  model_file_id: z.string().uuid("ID file model tidak valid.").nullable().optional(),
  material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]),
  color_name: z.string().trim().min(1, "Warna wajib diisi.").max(50),
  quantity: z.number().int().min(1, "Jumlah minimal 1.").max(500),
  post_processing: z
    .enum(["NONE", "BASIC_SANDING", "PAINTING", "ASSEMBLY"])
    .default("NONE"),
  deadline: z.string().datetime({ offset: true }),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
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

    const result = await listOrders(
      statusFilter,
      user.role === "SELLER" ? undefined : requireCustomerId(user)
    );
    return NextResponse.json(result);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser();
    assertRateLimit(`order:${user.id}`, "pesanan");
    const rawBody: unknown = await readJson(request);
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

    if (!parsed.data.model_file_id && !parsed.data.notes) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Unggah file 3D atau tulis benda yang ingin dicetak.",
        400
      );
    }

    // Pembeli selalu memesan atas namanya sendiri, apa pun isi body-nya.
    const customerId =
      user.role === "SELLER" ? parsed.data.customer_id : requireCustomerId(user);
    if (!customerId) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Pilih pelanggan terlebih dahulu.",
          },
        },
        { status: 400 }
      );
    }

    if (parsed.data.model_file_id) {
      await assertCanUseModelFile(user, parsed.data.model_file_id);
    }
    const created = await createOrder({
      ...parsed.data,
      customer_id: customerId,
    });
    if (user.role === "BUYER") {
      const run = await startAgentForBuyer(created.id, customerId);
      if (run) {
        after(() => runAgent({ runId: run.run_id, orderId: created.id }));
      }
    }
    return NextResponse.json(created, { status: 201 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
