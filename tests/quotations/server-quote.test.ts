import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPendingQuotationTool } from "@/lib/agent/tools/create-pending-quotation";
import { db } from "@/lib/db";
import { createOrder } from "@/lib/orders/create-order";
import { resetDemoData } from "@/lib/demo/seed-data";

const hasDatabase = Boolean(process.env.DATABASE_URL);

async function newRun(orderCode: string) {
  const order = await db.order.findUniqueOrThrow({
    where: { order_code: orderCode },
  });
  const run = await db.agentRun.create({
    data: { order_id: order.id, model_name: "tes" },
  });
  return { order, run: { runId: run.id, orderId: order.id } };
}

async function callTool(
  run: { runId: string; orderId: string },
  input: Record<string, unknown>
) {
  const execute = createPendingQuotationTool(run).execute!;
  return (await execute(
    {
      color_name: "Transparan",
      infill_percent: 20,
      wall_loops: 2,
      proposed_printer_id: null,
      proposed_start_iso: null,
      reasoning_summary: "Draf untuk pengujian angka server.",
      ...input,
    },
    { toolCallId: "tes", messages: [] }
  )) as Record<string, unknown> & { error?: { message: string } };
}

describe.skipIf(!hasDatabase)("Angka penawaran dari server", () => {
  beforeAll(() => resetDemoData(db));
  afterAll(() => resetDemoData(db));

  it("data contoh cocok dengan rumus dan harga filamen per warna", async () => {
    const quotes = await db.quotation.findMany({
      orderBy: { quotation_code: "asc" },
      take: 3,
    });
    // PLA Merah Rp165/g dan PLA Putih Rp185/g, bukan rata-rata PLA.
    expect(quotes.map((q) => q.rounded_price_idr)).toEqual([
      55500, 74000, 70500,
    ]);
    expect(quotes.map((q) => q.max_price_idr)).toEqual([79000, 110500, 103000]);
    expect(quotes.map((q) => Number(q.filament_grams_total))).toEqual([
      76.6, 98.4, 127.46,
    ]);

    const files = await db.modelFile.findMany();
    for (const file of files) {
      expect(file.size_bytes).toBeGreaterThan(10_000);
    }
  });

  it("menolak slot yang tidak sah tanpa menyimpan draf", async () => {
    const { run } = await newRun("ORD-2026-0003");
    const ender = await db.printer.findFirstOrThrow({
      where: { name: "Ender-3 V3 #3" },
    });
    const bambu = await db.printer.findFirstOrThrow({
      where: { name: "Bambu A1 #1" },
    });
    const at = (days: number) =>
      new Date(Date.now() + days * 86_400_000).toISOString();

    const cases: [string, string, RegExp][] = [
      [ender.id, at(1), /tidak mendukung material/],
      [bambu.id, at(-1), /sudah lewat/],
      [bambu.id, at(60), /melewati tanggal yang diminta/],
    ];
    for (const [printer, start, message] of cases) {
      const result = await callTool(run, {
        proposed_printer_id: printer,
        proposed_start_iso: start,
      });
      expect(result.error?.message).toMatch(message);
    }
    expect(
      await db.quotation.count({ where: { agent_run_id: run.runId } })
    ).toBe(0);
  });

  it("menghitung harga dari database dan idempoten per run", async () => {
    const { run } = await newRun("ORD-2026-0003");
    const first = await callTool(run, { hpp_idr: 1, rounded_price_idr: 1 });
    expect(first.rounded_price_idr).toBe(125000);
    expect(first.max_price_idr).toBe(170500);
    const second = await callTool(run, { infill_percent: 100 });
    expect(second.quotation_id).toBe(first.quotation_id);
  });

  it("beberapa agen yang selesai bersamaan tidak berebut nomor", async () => {
    const source = await db.order.findUniqueOrThrow({
      where: { order_code: "ORD-2026-0003" },
    });
    const orders = await Promise.all(
      Array.from({ length: 5 }, () =>
        createOrder({
          customer_id: source.customer_id,
          model_file_id: source.model_file_id,
          material_code: "PETG",
          color_name: "Transparan",
          quantity: 1,
          post_processing: "NONE",
          deadline: source.deadline.toISOString(),
        })
      )
    );
    const runs = await Promise.all(orders.map((o) => newRun(o.order_code)));
    const results = await Promise.all(runs.map(({ run }) => callTool(run, {})));
    expect(results.map((r) => r.error)).toEqual(Array(5).fill(undefined));
  });

  it("menolak run yang bukan milik pesanan atau modelnya belum terukur", async () => {
    const { run } = await newRun("ORD-2026-0004");
    const unmeasured = await callTool(run, { color_name: "Abu-abu" });
    expect(unmeasured.error?.message).toMatch(/belum terukur/);

    const other = await db.order.findUniqueOrThrow({
      where: { order_code: "ORD-2026-0001" },
    });
    const foreign = await callTool({ ...run, orderId: other.id }, {});
    expect(foreign.error?.message).toMatch(/tidak cocok/);
  });

  it("database menolak jadwal ganda walau pemeriksaan aplikasi terlewati", async () => {
    const schedule = await db.machineSchedule.findFirstOrThrow();
    const pending = await db.quotation.findUniqueOrThrow({
      where: { quotation_code: "QT-2026-0002" },
    });
    await expect(
      db.machineSchedule.create({
        data: {
          printer_id: schedule.printer_id,
          order_id: pending.order_id,
          quotation_id: pending.id,
          starts_at: schedule.starts_at,
          ends_at: schedule.ends_at,
        },
      })
    ).rejects.toThrow(/no_overlapping_printer_slots/);
  });
});
