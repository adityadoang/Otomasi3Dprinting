import type { MaterialCode, Quotation } from "@prisma/client";
import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { createWithNextCode } from "@/lib/document-code";
import { computeQuote } from "@/lib/quotations/compute-quote";
import { addMinutes } from "@/lib/utils/time";
import type { AgentRunContext } from "./context";

// Agen butuh beberapa detik antara mencari slot dan menyimpan draf.
const START_TOLERANCE_MS = 10 * 60_000;

class QuotationInputError extends Error {}

/** Slot usulan agen diperiksa ulang; waktu selesai selalu dihitung server. */
async function resolveSlot(
  order: { material_code: MaterialCode; deadline: Date },
  printerId: string,
  startIso: string,
  durationMinutes: number,
) {
  const start = new Date(startIso);
  const end = addMinutes(start, durationMinutes);
  const printer = await db.printer.findUnique({ where: { id: printerId } });
  if (
    !printer ||
    printer.status !== "ACTIVE" ||
    !printer.supported_materials.includes(order.material_code)
  ) {
    throw new QuotationInputError(
      "Mesin usulan tidak aktif atau tidak mendukung material pesanan.",
    );
  }
  if (start.getTime() < Date.now() - START_TOLERANCE_MS) {
    throw new QuotationInputError("Waktu mulai usulan sudah lewat.");
  }
  if (end > order.deadline) {
    throw new QuotationInputError(
      `Cetak ${durationMinutes} menit dari waktu mulai usulan melewati deadline.`,
    );
  }
  const conflict = await db.machineSchedule.findFirst({
    where: {
      printer_id: printer.id,
      status: { not: "CANCELLED" },
      starts_at: { lt: end },
      ends_at: { gt: start },
    },
    select: { id: true },
  });
  if (conflict) {
    throw new QuotationInputError(
      `Slot usulan di ${printer.name} bertabrakan dengan jadwal lain.`,
    );
  }
  return { printer_id: printer.id, proposed_start: start, proposed_end: end };
}

async function latestQuotationCode(
  prefix: string,
): Promise<string | undefined> {
  const latest = await db.quotation.findFirst({
    where: { quotation_code: { startsWith: prefix } },
    orderBy: { quotation_code: "desc" },
    select: { quotation_code: true },
  });
  return latest?.quotation_code;
}

export const createPendingQuotationTool = (run: AgentRunContext) =>
  tool({
    description:
      "Menyimpan draf quotation berstatus PENDING_APPROVAL untuk pesanan ini. Gramasi, durasi, HPP, harga, dan waktu selesai dihitung ulang oleh server dan dikembalikan. Tidak mengunci jadwal atau mengurangi stok.",
    inputSchema: z.object({
      color_name: z
        .string()
        .min(1)
        .max(50)
        .describe("Warna pesanan, atau warna alternatif bila stoknya kurang"),
      infill_percent: z.number().int().min(10).max(100).default(20),
      wall_loops: z.number().int().min(1).max(6).default(2),
      proposed_printer_id: z.string().uuid().nullable(),
      proposed_start_iso: z.string().datetime({ offset: true }).nullable(),
      reasoning_summary: z
        .string()
        .min(20)
        .max(1000)
        .describe("Alasan keputusan, tanpa menyebut angka harga"),
    }),
    execute: async (input) => {
      try {
        const agentRun = await db.agentRun.findUnique({
          where: { id: run.runId },
          include: {
            quotation: true,
            order: { include: { model_file: true } },
          },
        });
        if (!agentRun || agentRun.order_id !== run.orderId) {
          throw new QuotationInputError("Run agen tidak cocok dengan pesanan.");
        }
        if (agentRun.quotation) {
          return describeQuotation(agentRun.quotation);
        }
        if (agentRun.status !== "RUNNING") {
          throw new QuotationInputError("Run agen ini sudah tidak aktif.");
        }

        const { order } = agentRun;
        const quote = await computeQuote(
          {
            material_code: order.material_code,
            quantity: order.quantity,
            post_processing: order.post_processing,
            geometry_metadata: order.model_file?.geometry_metadata,
          },
          input,
        );
        const slot =
          input.proposed_printer_id && input.proposed_start_iso
            ? await resolveSlot(
                order,
                input.proposed_printer_id,
                input.proposed_start_iso,
                quote.max_print_minutes,
              )
            : { printer_id: null, proposed_start: null, proposed_end: null };

        const save = (quotationCode: string) =>
          db.$transaction(async (tx) => {
            const quotation = await tx.quotation.create({
              data: {
                quotation_code: quotationCode,
                order_id: order.id,
                agent_run_id: run.runId,
                status: "PENDING_APPROVAL",
                material_code: order.material_code,
                color_name: input.color_name,
                quantity: order.quantity,
                reasoning_summary: input.reasoning_summary,
                ...quote,
                ...slot,
              },
            });

            await tx.order.update({
              where: { id: order.id },
              data: { status: "AWAITING_APPROVAL" },
            });

            return quotation;
          });
        const created = await createWithNextCode(
          "QT",
          latestQuotationCode,
          save,
        );

        return describeQuotation(created);
      } catch (err: unknown) {
        return {
          error: {
            code:
              err instanceof QuotationInputError
                ? "VALIDATION_ERROR"
                : "QUOTATION_FAILED",
            message:
              err instanceof Error
                ? err.message
                : "Gagal menyimpan draf quotation.",
          },
        };
      }
    },
  });

function describeQuotation(q: Quotation) {
  return {
    quotation_id: q.id,
    status: q.status,
    filament_grams_total: Number(q.filament_grams_total),
    print_minutes_total: q.print_minutes_total,
    hpp_idr: q.hpp_idr,
    rounded_price_idr: q.rounded_price_idr,
    max_price_idr: q.max_price_idr,
    proposed_start: q.proposed_start?.toISOString() ?? null,
    proposed_end: q.proposed_end?.toISOString() ?? null,
    created_at: q.created_at.toISOString(),
  };
}
