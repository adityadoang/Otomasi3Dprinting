import type { OrderStatus } from "@prisma/client";
import { z } from "zod";
import { isRunAbandoned } from "@/lib/agent/start-order-agent";
import { forSeller, refundForSeller } from "@/lib/customers/privacy";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { downPaymentOf, paidTotal } from "@/lib/payments/balance";
import { checkFulfillable } from "@/lib/payments/fulfillment";
import { assessOrder } from "@/lib/orders/feasibility";
import { REJECTABLE_STATUSES } from "@/lib/orders/statuses";
import { fitsPrinter, modelBox } from "@/lib/printers/fit";
import { findSlotConflict } from "@/lib/scheduling/slot-conflict";
import { ratesFor } from "@/lib/pricing/cost-calculator";
import { loadPricingSettings } from "@/lib/pricing/settings";
import { explainQuote } from "@/lib/quotations/compute-quote";
import {
  buyerProgressDuration,
  isPrintOverdue,
  printProgress,
} from "@/lib/utils/progress";
import { addMinutes } from "@/lib/utils/time";

export function colorKey(item: { material_code: string; color_name: string }) {
  return `${item.material_code}|${item.color_name.trim().toLowerCase()}`;
}

export async function loadColorHex(): Promise<Map<string, string>> {
  const rows = await db.filament.findMany({
    select: { material_code: true, color_name: true, color_hex: true },
  });
  return new Map(rows.map((row) => [colorKey(row), row.color_hex]));
}

const shapeSchema = z.object({
  bounding_box_mm: z.object({ x: z.number(), y: z.number(), z: z.number() }),
  silhouette: z.array(z.number()).optional(),
});

/** Bentuk model untuk gambar lapisan; null bila modelnya belum terukur. */
export function modelShape(geometry: unknown) {
  const parsed = shapeSchema.safeParse(geometry);
  if (!parsed.success) {
    return null;
  }
  const { bounding_box_mm: box, silhouette } = parsed.data;
  return {
    height_ratio: box.z / Math.max(box.x, box.y, 1),
    silhouette: silhouette ?? [],
  };
}

export type ModelShape = ReturnType<typeof modelShape>;

/** customerId diisi untuk pembeli agar hanya pesanannya sendiri yang keluar. */
export async function listOrders(
  statusFilter?: OrderStatus,
  customerId?: string
) {
  const [orders, hex] = await Promise.all([
    db.order.findMany({
      where: { status: statusFilter, customer_id: customerId },
      include: {
        customer: { select: { name: true, is_synthetic: true } },
        model_file: { select: { original_name: true } },
        payments: { select: { status: true, kind: true } },
        quotations: {
          orderBy: { created_at: "desc" },
          take: 1,
          select: {
            status: true,
            max_price_idr: true,
            final_price_idr: true,
          },
        },
      },
      orderBy: { created_at: "desc" },
    }),
    loadColorHex(),
  ]);

  return {
    items: orders.map((order) => {
      const quotation = order.quotations[0];
      const paid = order.payments.filter((p) => p.status === "PAID");
      // Pembeli tidak boleh melihat angka yang belum disetujui penjual.
      const priceVisible =
        quotation &&
        quotation.status !== "REJECTED" &&
        (!customerId || quotation.status === "SENT_READY");
      return {
      id: order.id,
      order_code: order.order_code,
      title: order.model_file?.original_name ?? "Model dari deskripsi",
      color_hex: hex.get(colorKey(order)) ?? null,
      price_idr: priceVisible
        ? (quotation.final_price_idr ?? quotation.max_price_idr)
        : null,
      payment:
        paid.length === 0
          ? null
          : paid.length === 1 && paid[0].kind === "DOWN_PAYMENT"
            ? "DP 50%"
            : "Lunas",
      customer_name: customerId
        ? order.customer.name
        : forSeller(order.customer).name,
      material_code: order.material_code,
      color_name: order.color_name,
      quantity: order.quantity,
      deadline: order.deadline.toISOString(),
      status: order.status,
      };
    }),
    next_cursor: null,
  };
}

const BUYER_ACTION: Partial<Record<OrderStatus, string>> = {
  AWAITING_PAYMENT: "Bayar",
};

export async function listBuyerOrders(customerId: string) {
  const [orders, hex] = await Promise.all([db.order.findMany({
    where: { customer_id: customerId },
    include: {
      model_file: {
        select: { original_name: true, geometry_metadata: true },
      },
      schedules: { where: { status: { not: "CANCELLED" } } },
      payments: { select: { status: true, amount_idr: true } },
      refund: { select: { status: true, amount_idr: true } },
      quotations: {
        where: { status: "SENT_READY" },
        select: {
          max_price_idr: true,
          final_price_idr: true,
          print_minutes_total: true,
          max_print_minutes: true,
        },
      },
    },
    orderBy: { created_at: "desc" },
  }), loadColorHex()]);

  const cards = orders.map((order) => {
    const bill = order.quotations[0];
    const owes =
      bill?.final_price_idr != null &&
      bill.final_price_idr > paidTotal(order.payments);
    const schedule = order.schedules[0];
    const startedAt =
      order.status === "PRINTING" ? schedule?.actual_start : null;
    const buyerMinutes = buyerProgressDuration(
      schedule?.seller_estimated_minutes
    );
    const finishBy =
      order.status === "PRINTING"
        ? startedAt && buyerMinutes !== null
          ? addMinutes(startedAt, buyerMinutes)
          : null
        : order.status === "CONFIRMED"
          ? schedule?.ends_at
          : null;
    return {
      id: order.id,
      order_code: order.order_code,
      color_hex: hex.get(colorKey(order)) ?? null,
      shape: modelShape(order.model_file?.geometry_metadata),
      progress:
        startedAt && buyerMinutes !== null
          ? printProgress(startedAt, buyerMinutes)
          : null,
      overdue:
        startedAt != null &&
        buyerMinutes !== null &&
        isPrintOverdue(startedAt, buyerMinutes),
      finish_by: finishBy?.toISOString() ?? null,
      refund_idr:
        order.refund?.status === "AWAITING_BUYER"
          ? order.refund.amount_idr
          : null,
      balance_idr: owes
        ? bill.final_price_idr! - paidTotal(order.payments)
        : null,
      model_name: order.model_file?.original_name ?? null,
      material_code: order.material_code,
      color_name: order.color_name,
      quantity: order.quantity,
      deadline: order.deadline.toISOString(),
      status: order.status,
      price_idr: bill?.final_price_idr ?? bill?.max_price_idr ?? null,
      action: owes
        ? "Bayar sisanya"
        : order.refund?.status === "AWAITING_BUYER"
          ? "Periksa kembalian"
          : (BUYER_ACTION[order.status] ?? null),
    };
  });
  // Yang butuh tindakan pembeli selalu di atas.
  return cards.sort((a, b) => Number(!a.action) - Number(!b.action));
}

export type BuyerOrderCard = Awaited<
  ReturnType<typeof listBuyerOrders>
>[number];

export async function getOrderDetail(orderId: string) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      customer: true,
      model_file: true,
      payments: { orderBy: { created_at: "asc" } },
      refund: true,
      quotations: {
        orderBy: { created_at: "desc" },
        include: {
          printer: { select: { id: true, name: true, status: true } },
          schedule: true,
        },
      },
      agent_runs: {
        orderBy: { started_at: "desc" },
        include: {
          logs: {
            orderBy: { step_index: "asc" },
          },
        },
      },
    },
  });

  if (!order) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Pesanan tidak ditemukan.", 404);
  }

  const latest = order.quotations[0];
  const geometry = order.model_file?.geometry_metadata;
  const box = modelBox(geometry);
  const pending = latest?.status === "PENDING_APPROVAL" ? latest : null;
  const [
    activePrinters,
    filaments,
    breakdown,
    settings,
    feasibility,
    slotConflict,
  ] = await Promise.all([
    db.printer.findMany({
      where: {
        status: "ACTIVE",
        supported_materials: { has: order.material_code },
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        brand: true,
        model: true,
        build_volume_mm: true,
      },
    }),
    listFilaments(),
    latest ? explainQuote(latest, order.post_processing) : null,
    loadPricingSettings(),
    REJECTABLE_STATUSES.includes(order.status)
      ? assessOrder(
          { ...order, geometry_metadata: geometry },
          pending && {
            max_filament_grams: Number(pending.max_filament_grams),
            max_print_minutes: pending.max_print_minutes,
          }
        )
      : null,
    pending?.printer_id && pending.proposed_start
      ? findSlotConflict(db, {
          printer_id: pending.printer_id,
          start: pending.proposed_start,
          duration_minutes: pending.max_print_minutes,
          material_code: pending.material_code,
          deadline: order.deadline,
          box,
        })
      : null,
  ]);
  const filament = filaments.find((f) => colorKey(f) === colorKey(order));

  return {
    id: order.id,
    order_code: order.order_code,
    material_code: order.material_code,
    color_name: order.color_name,
    quantity: order.quantity,
    post_processing: order.post_processing,
    deadline: order.deadline.toISOString(),
    notes: order.notes,
    status: order.status,
    created_at: order.created_at.toISOString(),
    customer: forSeller({
      id: order.customer.id,
      name: order.customer.name,
      contact: order.customer.contact,
      is_synthetic: order.customer.is_synthetic,
    }),
    model_file: order.model_file
      ? {
          id: order.model_file.id,
          original_name: order.model_file.original_name,
          storage_path: order.model_file.storage_path,
          file_format: order.model_file.file_format,
          size_bytes: order.model_file.size_bytes,
          geometry_metadata: order.model_file.geometry_metadata,
        }
      : null,
    quotations: order.quotations.map((q) => ({
      id: q.id,
      quotation_code: q.quotation_code,
      order_id: q.order_id,
      agent_run_id: q.agent_run_id,
      status: q.status,
      material_code: q.material_code,
      color_name: q.color_name,
      quantity: q.quantity,
      filament_grams_total: Number(q.filament_grams_total),
      print_minutes_total: q.print_minutes_total,
      printer: q.printer,
      proposed_start: q.proposed_start?.toISOString() ?? null,
      proposed_end: q.proposed_end?.toISOString() ?? null,
      hpp_idr: q.hpp_idr,
      rounded_price_idr: q.rounded_price_idr,
      max_filament_grams: Number(q.max_filament_grams),
      max_print_minutes: q.max_print_minutes,
      price_ceiling_idr: q.price_ceiling_idr,
      max_price_idr: q.max_price_idr,
      has_custom_components: Boolean(q.price_components),
      final_filament_grams:
        q.final_filament_grams === null ? null : Number(q.final_filament_grams),
      final_print_minutes: q.final_print_minutes,
      final_price_idr: q.final_price_idr,
      margin_percent: Number(q.margin_percent),
      reasoning_summary: q.reasoning_summary,
      reject_reason: q.reject_reason,
      approved_by: q.approved_by,
      approved_at: q.approved_at?.toISOString() ?? null,
      created_at: q.created_at.toISOString(),
      schedule: q.schedule
        ? {
            id: q.schedule.id,
            printer_id: q.schedule.printer_id,
            starts_at: q.schedule.starts_at.toISOString(),
            ends_at: q.schedule.ends_at.toISOString(),
            status: q.schedule.status,
            seller_estimated_minutes: q.schedule.seller_estimated_minutes,
            actual_start: q.schedule.actual_start?.toISOString() ?? null,
            actual_end: q.schedule.actual_end?.toISOString() ?? null,
          }
        : null,
    })),
    agent_runs: order.agent_runs.map((r) => ({
      run_id: r.id,
      order_id: r.order_id,
      status: r.status,
      failure_reason: r.failure_reason,
      model_name: r.model_name,
      total_tokens: r.total_tokens,
      started_at: r.started_at.toISOString(),
      finished_at: r.finished_at?.toISOString() ?? null,
      logs: r.logs.map((l) => ({
        run_id: l.run_id,
        step_index: l.step_index,
        step_type: l.step_type,
        content: l.content,
        tool_name: l.tool_name,
        tool_input: l.tool_input,
        tool_output: l.tool_output,
        duration_ms: l.duration_ms,
        created_at: l.created_at.toISOString(),
      })),
    })),
    active_printers: activePrinters.filter((printer) =>
      fitsPrinter(box, printer.build_volume_mm)
    ),
    feasibility: feasibility && { ...feasibility, measured: box !== null },
    slot_conflict: slotConflict,
    material_advice: materialAdvice(order.agent_runs[0]?.logs, filaments),
    color_request: order.color_request,
    reject_reason: order.reject_reason,
    price_breakdown: breakdown,
    setup_fee: {
      normal: settings.setup_fee_idr,
      ceiling: ratesFor(settings, "ceiling").setup_fee,
    },
    filament: filament
      ? {
          brand: filament.brand,
          color_hex: filament.color_hex,
          available_grams: filament.available_grams,
        }
      : null,
    paid_idr: paidTotal(order.payments),
    payments: order.payments
      .filter((p) => p.status === "PAID")
      .map((p) => ({
        id: p.id,
        kind: p.kind,
        amount_idr: p.amount_idr,
        paid_at: p.paid_at?.toISOString() ?? null,
      })),
    refund: order.refund
      ? refundForSeller(
          {
            status: order.refund.status,
            amount_idr: order.refund.amount_idr,
            bank_name: order.refund.bank_name,
            account_no: order.refund.account_no,
            holder_name: order.refund.holder_name,
          },
          order.customer
        )
      : null,
    can_restart_agent:
      order.status === "PROCESSING" && isRunAbandoned(order.agent_runs[0]),
  };
}

const adviceSchema = z.object({
  recommended_material: z.string(),
  summary_id: z.string(),
});

/** Saran bahan terakhir dari agen, beserta ketersediaannya di toko. */
function materialAdvice(
  logs: { tool_name: string | null; tool_output: unknown }[] | undefined,
  filaments: Awaited<ReturnType<typeof listFilaments>>
) {
  const advice = logs
    ?.filter((log) => log.tool_name === "recommend_filament_material")
    .map((log) => adviceSchema.safeParse(log.tool_output).data)
    .findLast(Boolean);
  return advice
    ? {
        material_code: advice.recommended_material,
        reason: advice.summary_id,
        available: filaments.some(
          (f) =>
            f.material_code === advice.recommended_material &&
            f.printable &&
            f.available_grams >= 1
        ),
      }
    : null;
}

/** Tampilan pembeli: tanpa HPP, margin, alasan agen, maupun data pelanggan lain. */
export async function getBuyerOrderDetail(orderId: string, customerId: string) {
  const order = await db.order.findFirst({
    where: { id: orderId, customer_id: customerId },
    include: {
      model_file: true,
      payments: { orderBy: { created_at: "asc" } },
      refund: true,
      quotations: {
        where: { status: "SENT_READY" },
        orderBy: { created_at: "desc" },
        take: 1,
        include: { printer: { select: { name: true } }, schedule: true },
      },
    },
  });

  if (!order) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Pesanan tidak ditemukan.", 404);
  }

  const hex = await loadColorHex();
  const bill = order.quotations[0];
  const schedule = bill?.schedule;
  const buyerMinutes = buyerProgressDuration(
    schedule?.seller_estimated_minutes
  );
  const preview =
    bill && order.status === "AWAITING_PAYMENT"
      ? await checkFulfillable({
          ...bill,
          max_filament_grams: Number(bill.max_filament_grams),
          deadline: order.deadline,
          box: modelBox(order.model_file?.geometry_metadata),
        })
      : null;
  const finishBy =
    preview?.finish ??
    (order.status === "PRINTING"
      ? schedule?.actual_start && buyerMinutes !== null
        ? addMinutes(schedule.actual_start, buyerMinutes)
        : null
      : schedule?.ends_at) ??
    null;
  const paid = paidTotal(order.payments);

  return {
    id: order.id,
    order_code: order.order_code,
    status: order.status,
    material_code: order.material_code,
    color_name: order.color_name,
    color_request: order.color_request,
    reject_reason: order.reject_reason,
    quantity: order.quantity,
    color_hex: hex.get(colorKey(order)) ?? null,
    shape: modelShape(order.model_file?.geometry_metadata),
    progress:
      order.status === "PRINTING" &&
      schedule?.actual_start &&
      buyerMinutes !== null
        ? printProgress(schedule.actual_start, buyerMinutes)
        : null,
    overdue:
      order.status === "PRINTING" &&
      schedule?.actual_start != null &&
      buyerMinutes !== null &&
      isPrintOverdue(schedule.actual_start, buyerMinutes),
    post_processing: order.post_processing,
    deadline: order.deadline.toISOString(),
    notes: order.notes,
    created_at: order.created_at.toISOString(),
    completed_at: order.completed_at?.toISOString() ?? null,
    model: order.model_file
      ? {
          name: order.model_file.original_name,
          url: order.model_file.storage_path,
          geometry: order.model_file.geometry_metadata as {
            bounding_box_mm?: { x: number; y: number; z: number };
          } | null,
        }
      : null,
    bill: bill
      ? {
          max_price_idr: bill.max_price_idr,
          down_payment_idr: downPaymentOf(bill.max_price_idr),
          max_filament_grams: Number(bill.max_filament_grams),
          max_print_minutes: bill.max_print_minutes,
          final_price_idr: bill.final_price_idr,
          final_filament_grams:
            bill.final_filament_grams === null
              ? null
              : Number(bill.final_filament_grams),
          final_print_minutes: bill.final_print_minutes,
          approved_by: bill.approved_by,
          approved_at: bill.approved_at?.toISOString() ?? null,
          printer_name: schedule ? (bill.printer?.name ?? null) : null,
          started_at: schedule?.actual_start?.toISOString() ?? null,
          finished_at: schedule?.actual_end?.toISOString() ?? null,
        }
      : null,
    finish_by: finishBy?.toISOString() ?? null,
    scheduled: Boolean(schedule),
    payment_problem: preview?.problem ?? null,
    paid_idr: paid,
    balance_idr:
      bill?.final_price_idr != null
        ? Math.max(0, bill.final_price_idr - paid)
        : 0,
    has_open_payment: order.payments.some((p) => p.status === "PENDING"),
    payments: order.payments
      .filter((p) => p.status === "PAID")
      .map((p) => ({
        id: p.id,
        kind: p.kind,
        amount_idr: p.amount_idr,
        paid_at: p.paid_at?.toISOString() ?? null,
      })),
    refund: order.refund
      ? {
          status: order.refund.status,
          amount_idr: order.refund.amount_idr,
          account_hint: order.refund.account_no?.slice(-4) ?? null,
          bank_name: order.refund.bank_name,
          approved_at: order.refund.approved_at?.toISOString() ?? null,
          sent_at: order.refund.sent_at?.toISOString() ?? null,
        }
      : null,
  };
}

/** Untuk kotak "cek pesanan": pembeli hanya menemukan pesanannya sendiri. */
export async function findOrderIdByCode(code: string, customerId?: string) {
  const order = await db.order.findFirst({
    where: { order_code: code.trim().toUpperCase(), customer_id: customerId },
    select: { id: true },
  });
  return order?.id ?? null;
}

export type BuyerOrderDetail = Awaited<ReturnType<typeof getBuyerOrderDetail>>;

export async function getAgentRunDetail(runId: string) {
  const run = await db.agentRun.findUnique({
    where: { id: runId },
    include: {
      quotation: { select: { id: true } },
      logs: { orderBy: { step_index: "asc" } },
    },
  });

  if (!run) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      "Agent run tidak ditemukan.",
      404
    );
  }

  return {
    run_id: run.id,
    order_id: run.order_id,
    status: run.status,
    quotation_id: run.quotation?.id ?? null,
    failure_reason: run.failure_reason,
    model_name: run.model_name,
    total_tokens: run.total_tokens,
    started_at: run.started_at.toISOString(),
    finished_at: run.finished_at?.toISOString() ?? null,
    logs: run.logs.map((l) => ({
      run_id: l.run_id,
      step_index: l.step_index,
      step_type: l.step_type,
      content: l.content,
      tool_name: l.tool_name,
      tool_input: l.tool_input,
      tool_output: l.tool_output,
      duration_ms: l.duration_ms,
      created_at: l.created_at.toISOString(),
    })),
  };
}

export async function getQuotationDetail(quotationId: string) {
  const q = await db.quotation.findUnique({
    where: { id: quotationId },
    include: {
      printer: { select: { id: true, name: true } },
    },
  });

  if (!q) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      "Quotation tidak ditemukan.",
      404
    );
  }

  return {
    id: q.id,
    quotation_code: q.quotation_code,
    order_id: q.order_id,
    status: q.status,
    material_code: q.material_code,
    color_name: q.color_name,
    quantity: q.quantity,
    filament_grams_total: Number(q.filament_grams_total),
    print_minutes_total: q.print_minutes_total,
    printer: q.printer,
    proposed_start: q.proposed_start?.toISOString() ?? null,
    proposed_end: q.proposed_end?.toISOString() ?? null,
    hpp_idr: q.hpp_idr,
    rounded_price_idr: q.rounded_price_idr,
    max_price_idr: q.max_price_idr,
    margin_percent: Number(q.margin_percent),
    reasoning_summary: q.reasoning_summary,
    created_at: q.created_at.toISOString(),
  };
}

export async function listFilaments() {
  const [rows, printers] = await Promise.all([
    db.filament.findMany({
      orderBy: [{ material_code: "asc" }, { color_name: "asc" }],
    }),
    db.printer.findMany({
      where: { status: "ACTIVE" },
      select: { supported_materials: true },
    }),
  ]);
  const printable = new Set(printers.flatMap((p) => p.supported_materials));

  return rows.map((f) => ({
    id: f.id,
    material_code: f.material_code,
    brand: f.brand,
    color_name: f.color_name,
    color_hex: f.color_hex,
    stock_grams: Number(f.stock_grams),
    reserved_grams: Number(f.reserved_grams),
    available_grams: Math.max(
      0,
      Number(f.stock_grams) - Number(f.reserved_grams)
    ),
    price_per_spool_idr: f.price_per_spool_idr,
    spool_weight_grams: f.spool_weight_grams,
    printable: printable.has(f.material_code),
  }));
}

/** Pilihan bahan di formulir pesanan, tanpa harga beli dan jumlah stok. */
export async function listFilamentOptions() {
  return (await listFilaments()).map((f) => ({
    id: f.id,
    material_code: f.material_code,
    color_name: f.color_name,
    color_hex: f.color_hex,
    in_stock: f.available_grams >= 1,
    printable: f.printable,
  }));
}

export async function listCustomers() {
  return db.customer.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      contact: true,
      is_synthetic: true,
    },
  });
}

export async function getDemoOverview() {
  const [order, registeredOrders] = await Promise.all([
    db.order.findUnique({
      where: { order_code: "ORD-2026-0002" },
      select: { id: true, order_code: true },
    }),
    db.order.count({ where: { customer: { is_synthetic: false } } }),
  ]);
  return { order, registered_orders: registeredOrders };
}
