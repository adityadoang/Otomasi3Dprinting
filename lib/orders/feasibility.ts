import type { MaterialCode, PostProcessing } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { getMaxTriangles } from "@/lib/geometry/postprocess-types";
import { modelBox } from "@/lib/printers/fit";
import { computeQuote } from "@/lib/quotations/compute-quote";
import { findFreeSlots } from "@/lib/scheduling/find-slots";
import { formatGrams, MATERIAL_LABEL } from "@/lib/utils/labels";
import { formatWibDateTime } from "@/lib/utils/time";

const FULL_AFTER_MS = 7 * 24 * 60 * 60_000;

const triangleSchema = z.object({ triangle_count: z.number() });

export type Feasibility = {
  /** False bila tidak ada mesin yang bisa memuat modelnya. */
  can_schedule: boolean;
  reasons: string[];
};

/**
 * Memeriksa kelayakan dari data yang sudah ada, tanpa AI. Hasilnya hanya saran;
 * yang menolak pesanan tetap penjual.
 */
export async function assessOrder(
  order: {
    material_code: MaterialCode;
    color_name: string;
    quantity: number;
    post_processing: PostProcessing;
    deadline: Date;
    geometry_metadata: unknown;
  },
  quotation?: { max_filament_grams: number; max_print_minutes: number } | null
): Promise<Feasibility> {
  const box = modelBox(order.geometry_metadata);
  const triangles = triangleSchema.safeParse(order.geometry_metadata).data
    ?.triangle_count;
  const material = MATERIAL_LABEL[order.material_code];
  const reasons: string[] = [];

  const need =
    quotation ??
    (await computeQuote(order, {
      color_name: order.color_name,
      infill_percent: 20,
      wall_loops: 2,
    }).catch(() => null)); // Model yang belum terukur belum bisa dihitung.

  const [{ slots, compatiblePrinters }, activePrinters, filaments] =
    await Promise.all([
      findFreeSlots(db, {
        material_code: order.material_code,
        duration_minutes: need?.max_print_minutes ?? 1,
        earliest_start: new Date(),
        box,
      }),
      db.printer.count({
        where: {
          status: "ACTIVE",
          supported_materials: { has: order.material_code },
        },
      }),
      db.filament.findMany({
        where: { material_code: order.material_code },
      }),
    ]);

  const tooBig = activePrinters > 0 && compatiblePrinters === 0;
  if (tooBig && box) {
    const size = [box.x, box.y, box.z].map((v) => Math.round(v)).join(" × ");
    reasons.push(
      `Ukuran model ${size} mm tidak muat di mesin ${material} mana pun.`
    );
  }
  if (activePrinters === 0) {
    reasons.push(`Belum ada mesin yang siap mencetak ${material}.`);
  }

  const maxTriangles = getMaxTriangles();
  if (triangles !== undefined && triangles > maxTriangles) {
    reasons.push(
      `Model terlalu rumit: ${triangles.toLocaleString("id-ID")} segitiga, sedangkan batasnya ${maxTriangles.toLocaleString("id-ID")}.`
    );
  }

  const earliest = slots[0];
  if (earliest && earliest.start.getTime() > Date.now() + FULL_AFTER_MS) {
    reasons.push(
      `Mesin yang cocok penuh lebih dari 7 hari. Paling cepat mulai ${formatWibDateTime(earliest.start)}.`
    );
  } else if (earliest && need && earliest.end > order.deadline) {
    reasons.push(
      `Cetakan paling cepat selesai ${formatWibDateTime(earliest.end)}, melewati tanggal yang diminta.`
    );
  }

  if (need) {
    const wanted = order.color_name.trim().toLowerCase();
    const sameColor = filaments.filter(
      (f) => f.color_name.trim().toLowerCase() === wanted
    );
    // Warna yang ditulis bebas belum dicocokkan agen, jadi semua warna dihitung.
    const usable = sameColor.length > 0 ? sameColor : filaments;
    const available = Math.max(
      0,
      ...usable.map((f) => Number(f.stock_grams) - Number(f.reserved_grams))
    );
    if (available < need.max_filament_grams) {
      reasons.push(
        `Stok ${material}${sameColor.length > 0 ? ` ${order.color_name}` : ""} tersisa ${formatGrams(available)}, sedangkan pesanan ini butuh sampai ${formatGrams(need.max_filament_grams)}.`
      );
    }
  }

  return { can_schedule: !tooBig, reasons };
}
