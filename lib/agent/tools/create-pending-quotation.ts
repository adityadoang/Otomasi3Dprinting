import type { MaterialCode, Quotation } from "@prisma/client";
import { tool } from "ai";
import { z } from "zod";
import { db } from "@/lib/db";
import { createWithNextCode } from "@/lib/document-code";
import { fitsPrinter, modelBox } from "@/lib/printers/fit";
import { computeQuote } from "@/lib/quotations/compute-quote";
import { plainAgentText } from "@/lib/utils/agent-text";
import { addMinutes, toWibIso } from "@/lib/utils/time";
import type { AgentRunContext } from "./context";

// Agen butuh beberapa detik antara mencari slot dan menyimpan draf.
const START_TOLERANCE_MS = 10 * 60_000;

class QuotationInputError extends Error {}

/** Slot usulan agen diperiksa ulang; waktu selesai selalu dihitung server. */
async function resolveSlot(
  order: {
    material_code: MaterialCode;
    deadline: Date;
    model_file: { geometry_metadata: unknown } | null;
  },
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
  if (
    !fitsPrinter(
      modelBox(order.model_file?.geometry_metadata),
      printer.build_volume_mm,
    )
  ) {
    throw new QuotationInputError(
      `Model ini tidak muat di ${printer.name}. Pakai mesin dari find_available_printer_slot.`,
    );
  }
  if (start.getTime() < Date.now() - START_TOLERANCE_MS) {
    throw new QuotationInputError("Waktu mulai usulan sudah lewat.");
  }
  if (end > order.deadline) {
    throw new QuotationInputError(
      `Cetak ${durationMinutes} menit dari waktu mulai usulan melewati tanggal yang diminta.`,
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

/** Warna yang disimpan harus ada di stok, bukan karangan agen. */
async function resolveColor(
  order: { material_code: MaterialCode; color_name: string },
  chosen: string,
): Promise<string> {
  const rows = await db.filament.findMany({
    where: { material_code: order.material_code },
  });
  const wanted = chosen.trim().toLowerCase();
  const match = rows.find((f) => f.color_name.trim().toLowerCase() === wanted);
  if (match) {
    return match.color_name;
  }
  const inStock = rows.filter(
    (f) => Number(f.stock_grams) - Number(f.reserved_grams) > 0,
  );
  if (inStock.length === 0) {
    return order.color_name;
  }
  throw new QuotationInputError(
    `Warna ${chosen} tidak ada di stok. Pilih yang paling mendekati dari: ${inStock
      .map((f) => `${f.color_name} (${f.color_hex})`)
      .join(", ")}.`,
  );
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
        .describe("Warna dari stok: warna yang diminta, atau yang paling mendekati bila tidak tersedia"),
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
        const requested = order.color_request ?? order.color_name;
        const colorName = await resolveColor(order, input.color_name);
        const quote = await computeQuote(
          {
            material_code: order.material_code,
            quantity: order.quantity,
            post_processing: order.post_processing,
            geometry_metadata: order.model_file?.geometry_metadata,
          },
          { ...input, color_name: colorName },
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
                color_name: colorName,
                quantity: order.quantity,
                reasoning_summary: plainAgentText(input.reasoning_summary),
                ...quote,
                ...slot,
              },
            });

            const { count } = await tx.order.updateMany({
              where: { id: order.id, status: { not: "CANCELLED" } },
              data: {
                status: "AWAITING_APPROVAL",
                color_name: colorName,
                color_request:
                  requested.trim().toLowerCase() === colorName.toLowerCase()
                    ? null
                    : requested,
              },
            });
            if (count === 0) {
              throw new QuotationInputError(
                "Pesanan ini sudah ditolak penjual. Hentikan prosesnya.",
              );
            }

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
    proposed_start: q.proposed_start && toWibIso(q.proposed_start),
    proposed_end: q.proposed_end && toWibIso(q.proposed_end),
    created_at: toWibIso(q.created_at),
  };
}
