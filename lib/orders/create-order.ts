import type { MaterialCode, PostProcessing } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";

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

async function generateOrderCode(): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `ORD-${year}-`;
  const latest = await db.order.findFirst({
    where: { order_code: { startsWith: prefix } },
    orderBy: { order_code: "desc" },
    select: { order_code: true },
  });

  let nextNumber = 1;
  if (latest) {
    const suffix = latest.order_code.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      nextNumber = parsed + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(4, "0")}`;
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

  const orderCode = await generateOrderCode();
  const created = await db.order.create({
    data: {
      order_code: orderCode,
      customer_id: input.customer_id,
      model_file_id: input.model_file_id ?? null,
      material_code: input.material_code as MaterialCode,
      color_name: input.color_name,
      quantity: input.quantity,
      post_processing: input.post_processing as PostProcessing,
      deadline: deadlineDate,
      notes: input.notes ?? null,
      status: "DRAFT",
    },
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
