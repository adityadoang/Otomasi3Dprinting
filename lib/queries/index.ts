import type { OrderStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";

export async function listOrders(statusFilter?: OrderStatus) {
  const orders = await db.order.findMany({
    where: statusFilter ? { status: statusFilter } : undefined,
    include: {
      customer: { select: { name: true } },
      quotations: {
        orderBy: { created_at: "desc" },
        take: 1,
        select: { status: true },
      },
    },
    orderBy: { created_at: "desc" },
  });

  return {
    items: orders.map((order) => ({
      id: order.id,
      order_code: order.order_code,
      customer_name: order.customer.name,
      material_code: order.material_code,
      color_name: order.color_name,
      quantity: order.quantity,
      deadline: order.deadline.toISOString(),
      status: order.status,
      latest_quotation_status: order.quotations[0]?.status ?? null,
    })),
    next_cursor: null,
  };
}

export async function getOrderDetail(orderId: string) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      customer: true,
      model_file: true,
      quotations: {
        orderBy: { created_at: "desc" },
        include: {
          printer: { select: { id: true, name: true } },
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

  const activePrinters = await db.printer.findMany({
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
  });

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
    customer: {
      id: order.customer.id,
      name: order.customer.name,
      contact: order.customer.contact,
      is_synthetic: order.customer.is_synthetic,
    },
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
    active_printers: activePrinters,
  };
}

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
    margin_percent: Number(q.margin_percent),
    reasoning_summary: q.reasoning_summary,
    created_at: q.created_at.toISOString(),
  };
}

export async function listFilaments() {
  const rows = await db.filament.findMany({
    orderBy: [{ material_code: "asc" }, { color_name: "asc" }],
  });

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

export async function getDemoOrderOverview() {
  const order = await db.order.findUnique({
    where: { order_code: "ORD-2026-0002" },
    select: {
      id: true,
      order_code: true,
      status: true,
    },
  });
  return order;
}
