import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDemoData } from "@/lib/demo/seed-data";
import { addFilament, restockFilament } from "@/lib/inventory/filaments";
import {
  getOrderDetail,
  listFilamentOptions,
  listFilaments,
  listOrders,
} from "@/lib/queries";
import { getScheduleBoard, getSellerDashboard } from "@/lib/queries/seller";
import { wibDaysFromNow } from "@/lib/utils/wib-days";

describe.skipIf(!process.env.DATABASE_URL)("Halaman penjual", () => {
  beforeEach(() => resetDemoData(db));
  afterAll(() => resetDemoData(db));

  it("mencatat pembelian menambah stok dan mengubah harga", async () => {
    const [before] = await listFilaments();
    await restockFilament(before.id, {
      grams: 750,
      price_per_spool_idr: 199_000,
    });
    const after = (await listFilaments()).find((f) => f.id === before.id)!;
    expect(after.stock_grams).toBe(before.stock_grams + 750);
    expect(after.reserved_grams).toBe(before.reserved_grams);
    expect(after.price_per_spool_idr).toBe(199_000);
  });

  it("menolak bahan dan warna yang sudah ada", async () => {
    const existing = (await listFilaments()).find(
      (f) => f.material_code === "PLA"
    )!;
    const input = {
      material_code: "PLA" as const,
      brand: "Contoh",
      color_name: existing.color_name.toUpperCase(),
      color_hex: "#3b82f6",
      stock_grams: 1000,
      price_per_spool_idr: 180_000,
    };
    await expect(addFilament(input)).rejects.toThrow(/sudah ada/);
    const { id } = await addFilament({ ...input, color_name: "Ungu" });
    const added = await db.filament.findUniqueOrThrow({ where: { id } });
    const twin = await db.filament.findUniqueOrThrow({
      where: { id: existing.id },
    });
    expect(Number(added.density_g_cm3)).toBe(Number(twin.density_g_cm3));
  });

  it("menandai bahan yang mesinnya sedang dirawat", async () => {
    const filaments = await listFilaments();
    expect(
      filaments.filter((f) => !f.printable).map((f) => f.material_code)
    ).toEqual(["RESIN_STD"]);
  });

  it("pilihan bahan untuk pembeli tidak memuat harga beli dan jumlah stok", async () => {
    const options = await listFilamentOptions();
    expect(options.length).toBeGreaterThan(0);
    expect(Object.keys(options[0]).sort()).toEqual([
      "color_hex",
      "color_name",
      "id",
      "in_stock",
      "material_code",
      "printable",
    ]);
  });

  it("identitas pendaftar disamarkan dari penjual, tidak dari pemiliknya", async () => {
    const customer = await db.customer.create({
      data: {
        name: "Sari Uji Coba",
        contact: "0813 5555 7788",
        is_synthetic: false,
      },
    });
    const source = await db.order.findFirstOrThrow({
      where: { order_code: "ORD-2026-0003" },
    });
    await db.order.update({
      where: { id: source.id },
      data: { customer_id: customer.id },
    });

    const detail = await getOrderDetail(source.id);
    const forSellerList = await listOrders();
    const dashboard = await getSellerDashboard();
    const sent = JSON.stringify([detail, forSellerList, dashboard]);
    expect(sent).not.toContain("Sari Uji Coba");
    expect(sent).not.toContain("5555");
    expect(detail!.customer.name).toBe("Sari U. C.");

    const own = await listOrders(undefined, customer.id);
    expect(own.items[0].customer_name).toBe("Sari Uji Coba");
  });

  it("rincian harga cocok dengan penawaran, atau tidak ditampilkan", async () => {
    const order = await db.order.findFirstOrThrow({
      where: { status: "AWAITING_APPROVAL" },
    });
    const detail = await getOrderDetail(order.id);
    const quotation = detail!.quotations[0];
    const { estimate, ceiling } = detail!.price_breakdown!;
    expect(estimate.total).toBe(quotation.rounded_price_idr);
    expect(ceiling.total).toBe(quotation.price_ceiling_idr);
    const { total, ...parts } = ceiling;
    expect(Object.values(parts).reduce((sum, part) => sum + part, 0)).toBe(
      total
    );

    await db.filament.updateMany({ data: { price_per_spool_idr: 999_000 } });
    expect((await getOrderDetail(order.id))!.price_breakdown).toBeNull();
  });

  it("dasbor dan jadwal menampilkan cetakan yang sedang berjalan", async () => {
    const order = await db.order.findFirstOrThrow({
      where: { status: "PRINTING" },
    });
    const { printing } = await getSellerDashboard();
    expect(printing.map((work) => work.order_id)).toEqual([order.id]);
    expect(printing[0].late).toBe(false);
    expect(printing[0].progress).toBeGreaterThan(0);

    const board = await getScheduleBoard(wibDaysFromNow(0, 0));
    expect(board.works.map((work) => work.order_id)).toContain(order.id);

    // Slotnya sudah lewat, tetapi cetakannya belum ditutup penjual.
    await db.machineSchedule.updateMany({
      where: { order_id: order.id },
      data: {
        starts_at: wibDaysFromNow(-9, 0),
        actual_start: wibDaysFromNow(-9, 0),
        ends_at: wibDaysFromNow(-7, 0),
      },
    });
    const late = await getScheduleBoard(wibDaysFromNow(0, 0));
    const work = late.works.find((item) => item.order_id === order.id)!;
    expect(work.late).toBe(true);
    expect(work.progress).toBe(99);
  });

  it("pembeli tidak melihat harga yang belum disetujui penjual", async () => {
    const order = await db.order.findFirstOrThrow({
      where: { status: "AWAITING_APPROVAL" },
    });
    const find = async (customerId?: string) =>
      (await listOrders(undefined, customerId)).items.find(
        (item) => item.id === order.id
      )!;
    expect((await find()).price_idr).not.toBeNull();
    expect((await find(order.customer_id)).price_idr).toBeNull();
  });
});
