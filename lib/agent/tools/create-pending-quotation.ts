import type { MaterialCode } from "@prisma/client";
import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";

async function generateQuotationCode(): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `QT-${year}-`;
  const latest = await db.quotation.findFirst({
    where: { quotation_code: { startsWith: prefix } },
    orderBy: { quotation_code: "desc" },
    select: { quotation_code: true },
  });

  let nextNumber = 1;
  if (latest) {
    const suffix = latest.quotation_code.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      nextNumber = parsed + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(4, "0")}`;
}

export const createPendingQuotation = tool({
  description:
    "Membuat draf quotation dengan status PENDING_APPROVAL dan mengubah status pesanan menjadi AWAITING_APPROVAL. Idempoten per agent_run_id. Tidak mengunci jadwal atau mengurangi stok.",
  parameters: z.object({
    order_id: z.string().uuid(),
    agent_run_id: z.string().uuid(),
    material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]),
    color_name: z.string().min(1).max(50),
    quantity: z.number().int().min(1),
    filament_grams_total: z.number().positive(),
    print_minutes_total: z.number().int().positive(),
    proposed_printer_id: z.string().uuid().nullable(),
    proposed_start_iso: z.string().datetime({ offset: true }).nullable(),
    proposed_end_iso: z.string().datetime({ offset: true }).nullable(),
    hpp_idr: z.number().int().nonnegative(),
    rounded_price_idr: z.number().int().positive(),
    margin_percent: z.number().min(0).max(300),
    reasoning_summary: z.string().min(20).max(1000),
  }),
  execute: async (input) => {
    try {
      const existing = await db.quotation.findUnique({
        where: { agent_run_id: input.agent_run_id },
      });

      if (existing) {
        return {
          quotation_id: existing.id,
          status: "PENDING_APPROVAL" as const,
          created_at: existing.created_at.toISOString(),
        };
      }

      const quotationCode = await generateQuotationCode();

      const created = await db.$transaction(async (tx) => {
        const quotation = await tx.quotation.create({
          data: {
            quotation_code: quotationCode,
            order_id: input.order_id,
            agent_run_id: input.agent_run_id,
            printer_id: input.proposed_printer_id,
            status: "PENDING_APPROVAL",
            material_code: input.material_code as MaterialCode,
            color_name: input.color_name,
            quantity: input.quantity,
            filament_grams_total: input.filament_grams_total,
            print_minutes_total: input.print_minutes_total,
            proposed_start: input.proposed_start_iso
              ? new Date(input.proposed_start_iso)
              : null,
            proposed_end: input.proposed_end_iso
              ? new Date(input.proposed_end_iso)
              : null,
            hpp_idr: input.hpp_idr,
            rounded_price_idr: input.rounded_price_idr,
            margin_percent: input.margin_percent,
            reasoning_summary: input.reasoning_summary,
          },
        });

        await tx.order.update({
          where: { id: input.order_id },
          data: { status: "AWAITING_APPROVAL" },
        });

        return quotation;
      });

      return {
        quotation_id: created.id,
        status: "PENDING_APPROVAL" as const,
        created_at: created.created_at.toISOString(),
      };
    } catch (err: unknown) {
      return {
        error: {
          code: "DB_UNAVAILABLE",
          message:
            err instanceof Error
              ? err.message
              : "Gagal menyimpan draf quotation.",
        },
      };
    }
  },
});
