import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { startOrderAgentRun } from "@/lib/agent/start-order-agent";
import { createAgentTools } from "@/lib/agent/tools";
import {
  finishPrinting,
  markRefundSent,
  setPrintDuration,
  startPrinting,
} from "@/lib/critical-actions/production";
import {
  moveToAnotherPrinter,
  schedulePaidOrder,
} from "@/lib/critical-actions/schedule-order";
import { db } from "@/lib/db";
import { resetDemoData } from "@/lib/demo/seed-data";
import { createOrder } from "@/lib/orders/create-order";
import { assessOrder } from "@/lib/orders/feasibility";
import { cancelOwnOrder, rejectOrder } from "@/lib/orders/reject-order";
import { reconcileRefund } from "@/lib/payments/balance";
import { createCheckout, applyPaymentResult } from "@/lib/payments/service";
import { getBuyerOrderDetail, getOrderDetail } from "@/lib/queries";
import { getSellerDashboard } from "@/lib/queries/seller";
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

describeWithDb("pesanan yang sudah ditagih atau dibayar", () => {
  beforeEach(async () => {
    delete process.env.MIDTRANS_SERVER_KEY;
    await resetDemoData(db);
    await db.machineSchedule.deleteMany();
    await db.filament.updateMany({ data: { reserved_grams: 0 } });
  });
  afterAll(() => resetDemoData(db));

  const load = () =>
    db.order.findUniqueOrThrow({
      where: { order_code: "ORD-2026-0005" },
      include: {
        payments: true,
        refund: true,
        schedules: { include: { printer: true } },
        quotations: true,
      },
    });

  async function pay() {
    const order = await load();
    const { payment_id } = await createCheckout({
      orderId: order.id,
      customerId: order.customer_id,
      option: "FULL",
      origin: "http://localhost",
    });
    await applyPaymentResult(payment_id, "PAID", "simulasi");
    return load();
  }

  /** Menggeser jadwal pesanan ke waktu lain. */
  const shift = (id: string, startsIn: number, endsIn: number) =>
    db.machineSchedule.update({
      where: { id },
      data: {
        starts_at: addMinutes(new Date(), startsIn),
        ends_at: addMinutes(new Date(), endsIn),
      },
    });

  const reserve = async (printer_id: string, startsIn: number, endsIn: number) => {
    const quotation = await pendingQuotation();
    return db.machineSchedule.create({
      data: {
        printer_id,
        order_id: quotation.order_id,
        quotation_id: quotation.id,
        starts_at: addMinutes(new Date(), startsIn),
        ends_at: addMinutes(new Date(), endsIn),
        reserved_grams: 0,
      },
    });
  };

  it.each([undefined, 60])(
    "mulai lebih awal memindah jadwal ke sekarang (durasi %s)",
    async (estimated_minutes) => {
      const order = await pay();
      await shift(order.schedules[0].id, 1440, 2880);
      await startPrinting(order.id, { estimated_minutes });
      const { schedules, quotations } = await load();
      const minutes = estimated_minutes ?? quotations[0].max_print_minutes;
      expect(Math.abs(schedules[0].starts_at.getTime() - Date.now())).toBeLessThan(60_000);
      expect(
        schedules[0].ends_at.getTime() - schedules[0].starts_at.getTime()
      ).toBe(minutes * 60_000);
      await setPrintDuration(order.id, 30);
      await finishPrinting(order.id, { filament_grams: 10, print_minutes: 30 });
    }
  );

  it("menolak mulai di mesin yang tidak lagi cocok", async () => {
    const order = await pay();
    await db.printer.update({
      where: { id: order.schedules[0].printer_id },
      data: { build_volume_mm: "10x10x10" },
    });
    await expect(startPrinting(order.id)).rejects.toThrow(/tidak lagi cocok/);
  });

  it("menolak jam mulai yang sudah lewat atau terlalu jauh", async () => {
    const { id } = await pendingQuotation();
    for (const proposed_start of [
      "2020-01-01T00:00:00Z",
      "9999-12-31T00:00:00Z",
    ]) {
      await expect(
        editPendingQuotation(id, { proposed_start })
      ).rejects.toMatchObject({ statusCode: 400 });
    }
  });

  it("cetakan contoh memakai stok yang tercatat dan melepasnya saat selesai", async () => {
    await resetDemoData(db);
    const running = await db.machineSchedule.findFirstOrThrow({
      where: { status: "PRINTING" },
      include: { filament: true },
    });
    await finishPrinting(running.order_id, {
      filament_grams: 100,
      print_minutes: 60,
    });
    const after = await db.filament.findUniqueOrThrow({
      where: { id: running.filament_id! },
    });
    expect(Number(after.reserved_grams)).toBe(0);
    expect(Number(after.stock_grams)).toBe(
      Number(running.filament!.stock_grams) - 100
    );
  });

  it("menolak mulai lebih awal bila menabrak pesanan lain", async () => {
    const order = await pay();
    await shift(order.schedules[0].id, 1440, 2880);
    await reserve(order.schedules[0].printer_id, 20, 600);
    await expect(
      startPrinting(order.id, { estimated_minutes: 60 })
    ).rejects.toMatchObject({ statusCode: 409 });
    expect((await load()).status).toBe("CONFIRMED");
  });

  it("mesin yang cetakannya molor tidak dianggap kosong", async () => {
    const order = await pay();
    await startPrinting(order.id);
    const { printer_id, id } = order.schedules[0];
    await shift(id, -120, -10);
    const conflict = await findSlotConflict(db, {
      printer_id,
      start: new Date(),
      duration_minutes: 30,
      material_code: order.material_code,
      deadline: addMinutes(new Date(), 5 * 1440),
      box: null,
    });
    expect(conflict).not.toBeNull();
    const own = conflict!.suggestions.find((s) => s.printer_id === printer_id);
    if (own) {
      expect(new Date(own.start).getTime()).toBeGreaterThan(Date.now() + 60_000);
    }
  });

  it("mesin rusak: tidak bisa mulai, tetapi bisa dipindah", async () => {
    const order = await pay();
    const broken = order.schedules[0].printer_id;
    await db.printer.update({ where: { id: broken }, data: { status: "MAINTENANCE" } });
    await expect(startPrinting(order.id)).rejects.toThrow(/tidak siap/);
    expect((await getSellerDashboard()).decisions[0]).toMatchObject({
      order_id: order.id,
      action: "Pindahkan mesin",
    });

    await db.printer.updateMany({
      where: { id: { not: broken } },
      data: { status: "ACTIVE", supported_materials: { push: order.material_code } },
    });
    await moveToAnotherPrinter(order.id);
    const moved = await load();
    expect(moved.schedules).toHaveLength(1);
    expect(moved.schedules[0].printer_id).not.toBe(broken);
    expect(moved.quotations[0].printer_id).toBe(moved.schedules[0].printer_id);
    await db.printer.updateMany({ data: { status: "OFFLINE" } });
    await expect(moveToAnotherPrinter(order.id)).rejects.toThrow(/mesin lain/);
  });

  it("cetakan gagal: filamen terbuang mengurangi stok, pesanan diulang", async () => {
    const order = await pay();
    const { filament_id, reserved_grams } =
      await db.machineSchedule.findUniqueOrThrow({
        where: { id: order.schedules[0].id },
      });
    const stock = async () => {
      const row = await db.filament.findUniqueOrThrow({
        where: { id: filament_id! },
      });
      return [Number(row.stock_grams), Number(row.reserved_grams)];
    };
    const [before] = await stock();
    await db.printer.updateMany({
      data: { status: "ACTIVE", supported_materials: { push: order.material_code } },
    });

    await startPrinting(order.id);
    await expect(moveToAnotherPrinter(order.id)).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(moveToAnotherPrinter(order.id, before)).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
    });
    expect((await load()).status).toBe("PRINTING");

    await moveToAnotherPrinter(order.id, 12.5);
    expect((await load()).status).toBe("CONFIRMED");
    expect(await stock()).toEqual([before - 12.5, Number(reserved_grams)]);

    await startPrinting(order.id);
    await rejectOrder(order.id, {
      rejected_by: "Rina",
      reason: "Gagal lagi.",
      wasted_grams: 7.5,
    });
    expect(await stock()).toEqual([before - 20, 0]);
  });

  it("pembatalan penjual melepas mesin dan stok, lalu mengembalikan semua uang", async () => {
    const order = await pay();
    await startPrinting(order.id);
    await rejectOrder(order.id, {
      rejected_by: "Rina",
      reason: "Mesin rusak.",
      wasted_grams: 0,
    });
    const after = await load();
    expect(after.status).toBe("CANCELLED");
    expect(after.schedules[0].status).toBe("CANCELLED");
    expect(after.refund).toMatchObject({
      status: "AWAITING_BUYER",
      amount_idr: after.payments[0].amount_idr,
    });
    const reserved = await db.filament.aggregate({ _sum: { reserved_grams: true } });
    expect(Number(reserved._sum.reserved_grams)).toBe(0);
    const seen = await getBuyerOrderDetail(order.id, order.customer_id);
    expect(seen.refund?.amount_idr).toBe(after.payments[0].amount_idr);
  });

  it("pembeli hanya bisa membatalkan pesanannya sendiri yang belum dibayar", async () => {
    const order = await load();
    await expect(
      cancelOwnOrder(order.id, (await pendingQuotation()).order.customer_id === order.customer_id
        ? "00000000-0000-4000-8000-000000000000"
        : (await pendingQuotation()).order.customer_id)
    ).rejects.toMatchObject({ statusCode: 404 });
    const { payment_id } = await createCheckout({
      orderId: order.id,
      customerId: order.customer_id,
      option: "DOWN_PAYMENT",
      origin: "http://localhost",
    });
    await cancelOwnOrder(order.id, order.customer_id);
    expect((await load()).payments[0].status).toBe("CANCELLED");

    // Uang yang menyusul setelah pembatalan tetap dikembalikan penuh.
    await applyPaymentResult(payment_id, "PAID", "simulasi");
    const late = await load();
    expect(late.status).toBe("CANCELLED");
    expect(late.schedules).toHaveLength(0);
    expect(late.refund?.amount_idr).toBe(late.payments[0].amount_idr);
    await expect(schedulePaidOrder(order.id)).rejects.toBeTruthy();
  });

  it("uang yang masuk sesudah kembalian disetujui ikut dikembalikan", async () => {
    const paid = await pay();
    await rejectOrder(paid.id, { rejected_by: "Rina", reason: "Mesin rusak." });
    const first = paid.payments[0].amount_idr;
    await db.refund.update({
      where: { order_id: paid.id },
      data: { status: "APPROVED", bank_name: "Bank Uji" },
    });
    await db.payment.create({
      data: {
        order_id: paid.id,
        kind: "FULL",
        status: "PAID",
        amount_idr: 10_000,
        provider: "simulation",
        provider_order_id: "uji-uang-menyusul",
        expires_at: new Date(),
      },
    });
    await db.$transaction((tx) => reconcileRefund(tx, paid.id));
    expect((await load()).refund).toMatchObject({
      amount_idr: first + 10_000,
      status: "APPROVED",
      bank_name: "Bank Uji",
    });
    await expect(markRefundSent(paid.id, first)).rejects.toThrow(/baru berubah/);
    await markRefundSent(paid.id, first + 10_000);
    expect((await load()).refund?.status).toBe("SENT");
  });

  it("menolak tenggat lebih dari satu tahun", async () => {
    const order = await load();
    await expect(
      createOrder({
        ...baseOrder(),
        customer_id: order.customer_id,
        model_file_id: order.model_file_id,
        deadline: "9999-12-31T00:00:00Z",
      })
    ).rejects.toThrow(/satu tahun/);
  });

  it("pembeli tidak bisa membatalkan setelah membayar", async () => {
    const order = await pay();
    await expect(
      cancelOwnOrder(order.id, order.customer_id)
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("menyebut tanggal lewat, bukan mesin penuh", async () => {
    const order = await load();
    await db.order.update({
      where: { id: order.id },
      data: { deadline: addMinutes(new Date(), -5) },
    });
    const seen = await getBuyerOrderDetail(order.id, order.customer_id);
    expect(seen.payment_problem).toContain("sudah lewat");
  });

  it("agen tidak bisa mengganti file 3D pembeli", async () => {
    const quotation = await pendingQuotation();
    const { generate_3d_model_with_sculta } = createAgentTools({
      runId: quotation.agent_run_id,
      orderId: quotation.order_id,
    });
    const result = await generate_3d_model_with_sculta.execute!(
      { sculta_pipe: "box 20 20 20", file_name: "kotak" } as never,
      { toolCallId: "tes", messages: [] }
    );
    expect(JSON.stringify(result)).toContain("tidak boleh diganti");
    expect((await pendingQuotation()).order.model_file_id).toBe(
      quotation.order.model_file_id
    );
  });

  it("agen yang dimulai bersamaan hanya berjalan sekali", async () => {
    const { id } = await load();
    await db.order.update({ where: { id }, data: { status: "DRAFT" } });
    const llm = {
      provider: "custom",
      api_key: "tes",
      base_url: "http://127.0.0.1:1",
      model: "tes",
    } as never;
    const results = await Promise.allSettled(
      [1, 2, 3].map(() => startOrderAgentRun(id, llm))
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
});
