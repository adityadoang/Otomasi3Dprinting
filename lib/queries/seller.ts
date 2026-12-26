import type { Prisma } from "@prisma/client";
import { isRunAbandoned } from "@/lib/agent/start-order-agent";
import { forSeller } from "@/lib/customers/privacy";
import { db } from "@/lib/db";
import { wibDaysFromNow } from "@/lib/utils/wib-days";
import { REFILL_LIMIT_GRAMS } from "@/lib/inventory/filaments";
import { printProgress } from "@/lib/utils/progress";
import { addMinutes } from "@/lib/utils/time";
import { colorKey, listFilaments, loadColorHex, modelShape } from "./index";

/** Tool yang wajib dilewati agen untuk satu penawaran. */
const AGENT_STEPS = 6;

const workInclude = {
  printer: { select: { name: true } },
  quotation: {
    select: { print_minutes_total: true, max_print_minutes: true },
  },
  order: {
    include: {
      customer: { select: { name: true, is_synthetic: true } },
      model_file: {
        select: { original_name: true, geometry_metadata: true },
      },
    },
  },
} satisfies Prisma.MachineScheduleInclude;

type Work = Prisma.MachineScheduleGetPayload<{ include: typeof workInclude }>;

function describeWork(work: Work, hex: Map<string, string>) {
  const { order } = work;
  const printing = work.status === "PRINTING" && work.actual_start !== null;
  const sellerMinutes = work.seller_estimated_minutes;
  const hasSellerDuration =
    printing && sellerMinutes !== null && sellerMinutes > 0;
  const finishBy = hasSellerDuration
    ? addMinutes(work.actual_start!, sellerMinutes)
    : work.ends_at;
  return {
    id: work.id,
    order_id: order.id,
    order_code: order.order_code,
    title: order.model_file?.original_name ?? order.order_code,
    customer_name: forSeller(order.customer).name,
    quantity: order.quantity,
    printer_id: work.printer_id,
    printer_name: work.printer.name,
    color_hex: hex.get(colorKey(order)) ?? null,
    shape: modelShape(order.model_file?.geometry_metadata),
    status: work.status,
    starts_at: (work.actual_start ?? work.starts_at).toISOString(),
    ends_at: (work.actual_end ?? finishBy).toISOString(),
    late: printing && finishBy.getTime() < Date.now(),
    progress: hasSellerDuration
      ? printProgress(work.actual_start!, sellerMinutes)
      : null,
  };
}

export type ScheduledWork = ReturnType<typeof describeWork>;

export function countPendingApprovals() {
  return db.order.count({ where: { status: "AWAITING_APPROVAL" } });
}

type Decision = {
  order_id: string;
  title: string;
  detail: string;
  note: string;
  price_idr: number | null;
  start_at: string | null;
  action: string;
};

export async function getSellerDashboard() {
  const weekStart = wibDaysFromNow(-6, 0);
  const [orders, works, printers, payments, filaments, hex] = await Promise.all(
    [
      db.order.findMany({
        where: {
          OR: [
            { status: { notIn: ["COMPLETED", "CANCELLED"] } },
            // Kembalian yang belum ditransfer tetap harus terlihat.
            { refund: { status: "APPROVED" } },
          ],
        },
        include: {
          customer: { select: { name: true, is_synthetic: true } },
          model_file: { select: { original_name: true } },
          refund: true,
          schedules: {
            where: { status: { not: "CANCELLED" } },
            select: { printer: { select: { name: true, status: true } } },
          },
          quotations: {
            where: { status: "PENDING_APPROVAL" },
            include: { printer: { select: { name: true } } },
          },
          agent_runs: {
            orderBy: { started_at: "desc" },
            take: 1,
            include: {
              logs: {
                where: { step_type: "TOOL_RESULT" },
                select: { tool_name: true },
              },
            },
          },
        },
        orderBy: { created_at: "asc" },
      }),
      db.machineSchedule.findMany({
        where: { status: "PRINTING" },
        include: workInclude,
        orderBy: { ends_at: "asc" },
      }),
      db.printer.findMany({ select: { status: true } }),
      db.payment.findMany({
        where: { status: "PAID", paid_at: { gte: weekStart } },
        select: { amount_idr: true, order_id: true },
      }),
      listFilaments(),
      loadColorHex(),
    ]
  );

  // Pesanan yang uangnya sudah masuk selalu didahulukan.
  const paidFirst: Decision[] = [];
  const decisions: Decision[] = [];
  const calculating: { order_id: string; title: string; step: number }[] = [];

  for (const order of orders) {
    const base = {
      order_id: order.id,
      title: order.model_file?.original_name ?? order.order_code,
      detail: `${forSeller(order.customer).name}, ${order.quantity} buah`,
      price_idr: null,
      start_at: null,
    };
    const draft = order.quotations[0];
    const run = order.agent_runs[0];
    const printer = order.schedules[0]?.printer;
    if (order.status === "AWAITING_APPROVAL" && draft) {
      decisions.push({
        ...base,
        price_idr: draft.max_price_idr,
        start_at: draft.proposed_start?.toISOString() ?? null,
        note: draft.printer
          ? `Agen mengusulkan ${draft.printer.name}`
          : "Agen belum menemukan mesin yang kosong",
        action: "Periksa",
      });
    } else if (order.status === "CONFIRMED" && order.schedules.length === 0) {
      paidFirst.push({
        ...base,
        note: "Sudah dibayar, tetapi mesin atau stoknya belum bisa dipesan",
        action: "Jadwalkan",
      });
    } else if (
      printer &&
      printer.status !== "ACTIVE" &&
      ["CONFIRMED", "PRINTING"].includes(order.status)
    ) {
      paidFirst.push({
        ...base,
        note: `Sudah dibayar, tetapi ${printer.name} sedang tidak siap`,
        action: "Pindahkan mesin",
      });
    } else if (order.refund?.status === "APPROVED") {
      paidFirst.push({
        ...base,
        price_idr: order.refund.amount_idr,
        note: "Pembeli sudah menyetujui kembaliannya",
        action: "Kirim kembalian",
      });
    } else if (order.status === "PROCESSING" && !isRunAbandoned(run)) {
      calculating.push({
        order_id: order.id,
        title: base.title,
        step: Math.min(
          AGENT_STEPS,
          new Set(run.logs.map((log) => log.tool_name)).size + 1
        ),
      });
    } else if (
      order.status === "DRAFT" ||
      order.status === "NEEDS_REVISION" ||
      order.status === "PROCESSING"
    ) {
      decisions.push({
        ...base,
        note:
          order.status === "DRAFT"
            ? "Belum dihitung agen"
            : order.status === "PROCESSING"
              ? "Agen berhenti sebelum selesai"
              : "Penawaran terakhir ditolak",
        action: "Buka pesanan",
      });
    }
  }

  return {
    decisions: [...paidFirst, ...decisions],
    calculating,
    agent_steps: AGENT_STEPS,
    printing: works.map((work) => describeWork(work, hex)),
    printers: {
      total: printers.length,
      maintenance: printers.filter((p) => p.status !== "ACTIVE").length,
    },
    payments: {
      total_idr: payments.reduce((sum, p) => sum + p.amount_idr, 0),
      orders: new Set(payments.map((p) => p.order_id)).size,
    },
    low_filaments: filaments.filter(
      (f) => f.available_grams < REFILL_LIMIT_GRAMS
    ),
  };
}

export type SellerDashboard = Awaited<ReturnType<typeof getSellerDashboard>>;

export const BOARD_DAYS = 2;

/** Jadwal semua mesin selama dua hari, mulai tengah malam WIB di `start`. */
export async function getScheduleBoard(start: Date) {
  const end = addMinutes(start, BOARD_DAYS * 24 * 60);
  const [printers, works, next, offers, waiting, hex] = await Promise.all([
    db.printer.findMany({ orderBy: { name: "asc" } }),
    db.machineSchedule.findMany({
      where: {
        status: { not: "CANCELLED" },
        starts_at: { lt: end },
        // Cetakan yang molor tetap tampil walau slotnya sudah lewat.
        OR: [{ ends_at: { gt: start } }, { status: "PRINTING" }],
      },
      include: workInclude,
      orderBy: { starts_at: "asc" },
    }),
    db.machineSchedule.findMany({
      where: { status: { in: ["RESERVED", "PRINTING"] } },
      include: workInclude,
      orderBy: { ends_at: "asc" },
      take: 4,
    }),
    db.quotation.findMany({
      where: {
        printer_id: { not: null },
        proposed_start: { not: null },
        proposed_end: { not: null },
        OR: [
          { status: "PENDING_APPROVAL" },
          { status: "SENT_READY", order: { status: "AWAITING_PAYMENT" } },
        ],
      },
      include: {
        printer: { select: { name: true } },
        order: {
          include: { model_file: { select: { original_name: true } } },
        },
      },
      orderBy: { proposed_start: "asc" },
    }),
    db.order.findMany({
      where: {
        status: { in: ["DRAFT", "PROCESSING", "NEEDS_REVISION"] },
      },
      select: { order_code: true, material_code: true },
    }),
    loadColorHex(),
  ]);

  const proposals = offers.map((offer) => ({
    order_id: offer.order_id,
    order_code: offer.order.order_code,
    title: offer.order.model_file?.original_name ?? offer.order.order_code,
    printer_id: offer.printer_id!,
    printer_name: offer.printer!.name,
    color_hex: hex.get(colorKey(offer)) ?? null,
    starts_at: offer.proposed_start!.toISOString(),
    ends_at: offer.proposed_end!.toISOString(),
    max_print_minutes: offer.max_print_minutes,
    reasoning_summary: offer.reasoning_summary,
    status: offer.order.status,
  }));

  return {
    start: start.toISOString(),
    printers: printers.map((printer) => ({
      id: printer.id,
      name: printer.name,
      materials: printer.supported_materials,
      status: printer.status,
      blocked_orders: waiting
        .filter((order) =>
          printer.supported_materials.includes(order.material_code)
        )
        .map((order) => order.order_code),
    })),
    works: works.map((work) => describeWork(work, hex)),
    proposals,
    next: next.map((work) => describeWork(work, hex)),
  };
}

export type ScheduleBoardData = Awaited<ReturnType<typeof getScheduleBoard>>;
