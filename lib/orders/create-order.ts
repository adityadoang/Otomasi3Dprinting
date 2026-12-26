import type { MaterialCode, PostProcessing, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { createWithNextCode } from "@/lib/document-code";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { MAX_AHEAD_MS } from "@/lib/utils/time";

export type CreateOrderInput = {
  customer_id: string;
  model_file_id?: string | null;
  material_code: "PLA" | "PETG" | "ABS" | "RESIN_STD";
  color_name: string;
  quantity: number;
  post_processing: "NONE" | "BASIC_SANDING" | "PAINTING" | "ASSEMBLY";
  deadline: string;
  notes?: string | null;
};

async function latestOrderCode(prefix: string): Promise<string | undefined> {
  const latest = await db.order.findFirst({
    where: { order_code: { startsWith: prefix } },
    orderBy: { order_code: "desc" },
    select: { order_code: true },
  });
  return latest?.order_code;
}

function createWithFreshCode(
  data: Omit<Prisma.OrderUncheckedCreateInput, "order_code">
) {
  return createWithNextCode("ORD", latestOrderCode, (order_code) =>
    db.order.create({ data: { ...data, order_code } })
  );
}

export async function createOrder(input: CreateOrderInput) {
  const customer = await db.customer.findUnique({
    where: { id: input.customer_id },
  });
  if (!customer) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      "Pelanggan tidak ditemukan.",
      404
    );
  }

  if (input.model_file_id) {
    const file = await db.modelFile.findUnique({
      where: { id: input.model_file_id },
    });
    if (!file) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        "File model 3D tidak ditemukan.",
        404
      );
    }
  }

  const deadlineDate = new Date(input.deadline);
  if (Number.isNaN(deadlineDate.getTime())) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Format deadline tidak valid.",
      400
    );
  }

  if (deadlineDate <= new Date()) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Tanggal yang diminta sudah lewat.",
      400
    );
  }

  if (deadlineDate.getTime() - Date.now() > MAX_AHEAD_MS) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Tanggal yang diminta paling jauh satu tahun dari sekarang.",
      400
    );
  }

  const created = await createWithFreshCode({
    customer_id: input.customer_id,
    model_file_id: input.model_file_id ?? null,
    material_code: input.material_code as MaterialCode,
    color_name: input.color_name,
    quantity: input.quantity,
    post_processing: input.post_processing as PostProcessing,
    deadline: deadlineDate,
    notes: input.notes ?? null,
    status: "DRAFT",
  });

  return {
    id: created.id,
    order_code: created.order_code,
    customer_id: created.customer_id,
    model_file_id: created.model_file_id,
    material_code: created.material_code,
    color_name: created.color_name,
    quantity: created.quantity,
    post_processing: created.post_processing,
    deadline: created.deadline.toISOString(),
    notes: created.notes,
    status: created.status,
    created_at: created.created_at.toISOString(),
  };
}
