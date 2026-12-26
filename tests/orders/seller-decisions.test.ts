import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createAgentTools } from "@/lib/agent/tools";
import { db } from "@/lib/db";
import { resetDemoData } from "@/lib/demo/seed-data";
import { assessOrder } from "@/lib/orders/feasibility";
import { rejectOrder } from "@/lib/orders/reject-order";
import { getBuyerOrderDetail, getOrderDetail } from "@/lib/queries";
import { editPendingQuotation } from "@/lib/quotations/edit-quotation";
import { findSlotConflict } from "@/lib/scheduling/slot-conflict";
import { addMinutes } from "@/lib/utils/time";

const dbUrl = process.env.DATABASE_URL ?? "";
const describeWithDb =
  dbUrl.length > 0 && !dbUrl.includes("user:password@")
    ? describe
    : describe.skip;

const geometry = (side: number, triangles = 12) => ({
  volume_cm3: 8,
  triangle_count: triangles,
  bounding_box_mm: { x: side, y: 20, z: 20 },
});

const baseOrder = () => ({
  material_code: "PLA" as const,
  color_name: "Putih",
  quantity: 1,
  post_processing: "NONE" as const,
  deadline: addMinutes(new Date(), 30 * 24 * 60),
  geometry_metadata: geometry(20),
});

const pendingQuotation = () =>
  db.quotation.findFirstOrThrow({
    where: { quotation_code: "QT-2026-0002" },
    include: { order: true },
  });

describeWithDb("keputusan penjual", () => {
  beforeEach(() => resetDemoData(db));
  afterAll(() => resetDemoData(db));

  it("tidak menyarankan penolakan untuk pesanan yang wajar", async () => {
    expect(await assessOrder(baseOrder())).toEqual({
      can_schedule: true,
      reasons: [],
    });
  });

  it("menyebut model yang terlalu besar, terlalu rumit, dan stok kurang", async () => {
    const big = await assessOrder({
      ...baseOrder(),
      geometry_metadata: geometry(900),
    });
    expect(big.can_schedule).toBe(false);
    expect(big.reasons.join(" ")).toContain("tidak muat");

    const complex = await assessOrder({
      ...baseOrder(),
      geometry_metadata: geometry(20, 300_001),
    });
    expect(complex.can_schedule).toBe(true);
    expect(complex.reasons.join(" ")).toContain("terlalu rumit");

    const hungry = await assessOrder({ ...baseOrder(), quantity: 500 });
    expect(hungry.reasons.join(" ")).toContain("Stok PLA Putih");
  });

  it("menyebut mesin yang penuh lebih dari 7 hari", async () => {
    const quotation = await pendingQuotation();
    // Hanya satu mesin yang aktif, dan mesin itu terisi 8 hari.
    await db.printer.updateMany({
      where: { id: { not: quotation.printer_id! } },
      data: { status: "OFFLINE" },
    });
    await db.machineSchedule.deleteMany();
    const now = new Date();
    await db.machineSchedule.create({
      data: {
        printer_id: quotation.printer_id!,
        order_id: quotation.order_id,
        quotation_id: quotation.id,
        starts_at: now,
        ends_at: addMinutes(now, 8 * 24 * 60),
        reserved_grams: 0,
      },
    });
    const { reasons } = await assessOrder(baseOrder());
    expect(reasons.join(" ")).toContain("penuh lebih dari 7 hari");
  });

  it("membatalkan pesanan dan menunjukkan alasannya ke pembeli", async () => {
    const quotation = await pendingQuotation();
    await rejectOrder(quotation.order_id, {
      rejected_by: "Rina",
      reason: "Modelnya terlalu besar.",
    });

    const seen = await getBuyerOrderDetail(
      quotation.order_id,
      quotation.order.customer_id
    );
    expect(seen.status).toBe("CANCELLED");
    expect(seen.reject_reason).toBe("Modelnya terlalu besar.");
    const after = await pendingQuotation();
    expect(after.status).toBe("REJECTED");

    await expect(
      rejectOrder(quotation.order_id, { rejected_by: "Rina", reason: "Lagi" })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("menyarankan jam setelah mesin selesai dan bisa langsung dipakai", async () => {
    const quotation = await pendingQuotation();
    await db.machineSchedule.deleteMany();
    const start = addMinutes(new Date(), 24 * 60);
    const busyUntil = addMinutes(start, 93);
    await db.machineSchedule.create({
      data: {
        printer_id: quotation.printer_id!,
        order_id: quotation.order_id,
        quotation_id: quotation.id,
        starts_at: start,
        ends_at: busyUntil,
        reserved_grams: 0,
      },
    });
    const attempt = {
      printer_id: quotation.printer_id!,
      proposed_start: start.toISOString(),
    };
    await expect(
      editPendingQuotation(quotation.id, attempt)
    ).rejects.toMatchObject({ code: "SLOT_CONFLICT", statusCode: 409 });

    const conflict = await findSlotConflict(db, {
      printer_id: quotation.printer_id!,
      start,
      duration_minutes: quotation.max_print_minutes,
      material_code: quotation.material_code,
      deadline: quotation.order.deadline,
      box: null,
    });
    const same = conflict!.suggestions.find(
      (slot) => slot.printer_id === quotation.printer_id
    )!;
    const wait = new Date(same.start).getTime() - busyUntil.getTime();
    expect(wait).toBeGreaterThanOrEqual(0);
    expect(wait).toBeLessThan(5 * 60_000);

    await editPendingQuotation(quotation.id, {
      printer_id: same.printer_id,
      proposed_start: same.start,
    });
    expect((await getOrderDetail(quotation.order_id)).slot_conflict).toBeNull();
  });

  it("mengusulkan jam ke agen yang tidak bertumpuk dengan cetakan sebelumnya", async () => {
    const quotation = await pendingQuotation();
    await db.printer.updateMany({
      where: { id: { not: quotation.printer_id! } },
      data: { status: "OFFLINE" },
    });
    await db.machineSchedule.deleteMany();
    const busyUntil = new Date(Date.now() + 60 * 60_000);
    busyUntil.setSeconds(40, 968);
    await db.machineSchedule.create({
      data: {
        printer_id: quotation.printer_id!,
        order_id: quotation.order_id,
        quotation_id: quotation.id,
        starts_at: new Date(),
        ends_at: busyUntil,
        reserved_grams: 0,
      },
    });
    const { find_available_printer_slot } = createAgentTools({
      runId: quotation.agent_run_id,
      orderId: quotation.order_id,
    });
    const result = (await find_available_printer_slot.execute!(
      {
        material_code: "PLA",
        duration_minutes: 23,
        deadline_iso: addMinutes(new Date(), 3 * 24 * 60).toISOString(),
      },
      { toolCallId: "tes", messages: [] }
    )) as { candidate_slots: { start_iso: string }[] };
    const start = new Date(result.candidate_slots[0].start_iso);
    expect(start.getTime()).toBeGreaterThanOrEqual(busyUntil.getTime());
  });

  it("menyimpan warna terdekat dari stok beserta warna yang diminta", async () => {
    const { order_id } = await pendingQuotation();
    await db.quotation.deleteMany({ where: { order_id } });
    await db.order.update({
      where: { id: order_id },
      data: { status: "PROCESSING", color_name: "putih tulang" },
    });
    const run = await db.agentRun.create({
      data: { order_id, status: "RUNNING", model_name: "tes" },
    });
    const { create_pending_quotation } = createAgentTools({
      runId: run.id,
      orderId: order_id,
    });
    const save = (color_name: string) =>
      create_pending_quotation.execute!(
        {
          color_name,
          infill_percent: 20,
          wall_loops: 2,
          proposed_printer_id: null,
          proposed_start_iso: null,
          reasoning_summary: "**Putih** paling dekat dengan putih tulang.",
        },
        { toolCallId: "tes", messages: [] }
      );

    expect(await save("putih tulang")).toMatchObject({
      error: { message: expect.stringContaining("Putih (#") },
    });
    expect(await save("putih")).toMatchObject({ status: "PENDING_APPROVAL" });
    const order = await db.order.findUniqueOrThrow({
      where: { id: order_id },
      include: { quotations: true },
    });
    expect(order).toMatchObject({
      color_name: "Putih",
      color_request: "putih tulang",
    });
    expect(order.quotations[0].reasoning_summary).toBe(
      "Putih paling dekat dengan putih tulang."
    );
  });
});
