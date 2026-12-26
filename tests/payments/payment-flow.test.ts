import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  finishPrinting,
  handOverOrder,
  startPrinting,
} from "@/lib/critical-actions/production";
import { db } from "@/lib/db";
import { resetDemoData } from "@/lib/demo/seed-data";
import { mapTransactionStatus } from "@/lib/payments/midtrans";
import {
  applyPaymentResult,
  createCheckout,
  type CheckoutOption,
} from "@/lib/payments/service";
import { editPendingQuotation } from "@/lib/quotations/edit-quotation";

describe("Status Midtrans", () => {
  it.each([
    ["settlement", undefined, "PAID"],
    ["capture", "accept", "PAID"],
    ["capture", "challenge", null],
    ["pending", undefined, null],
    ["deny", "deny", null],
    ["expire", undefined, "EXPIRED"],
    ["cancel", undefined, "FAILED"],
  ])("%s / %s menjadi %s", (status, fraud, expected) => {
    expect(mapTransactionStatus(status, fraud)).toBe(expected);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("Alur pembayaran", () => {
  beforeEach(async () => {
    delete process.env.MIDTRANS_SERVER_KEY;
    await resetDemoData(db);
  });
  afterAll(async () => {
    await resetDemoData(db);
  });

  // Pot: hitungan agen Rp70.500, harga maksimal Rp103.000.
  const loadPot = () =>
    db.order.findUniqueOrThrow({
      where: { order_code: "ORD-2026-0005" },
      include: { payments: true, refund: true, schedules: true, quotations: true },
    });

  async function checkout(option: CheckoutOption) {
    const order = await loadPot();
    return createCheckout({
      orderId: order.id,
      customerId: order.customer_id,
      option,
      origin: "http://localhost",
    });
  }

  async function pay(option: CheckoutOption) {
    const { payment_id } = await checkout(option);
    await applyPaymentResult(payment_id, "PAID", "simulasi");
    return payment_id;
  }

  async function print(grams: number, minutes: number) {
    const { id } = await loadPot();
    await startPrinting(id);
    await finishPrinting(id, { filament_grams: grams, print_minutes: minutes });
  }

  it("DP mengunci mesin dan stok tepat sekali walau notifikasi berulang", async () => {
    const before = await loadPot();
    expect(before.schedules).toHaveLength(0);

    const paymentId = await pay("DOWN_PAYMENT");
    await Promise.all([
      applyPaymentResult(paymentId, "PAID", "simulasi"),
      applyPaymentResult(paymentId, "PAID", "simulasi"),
    ]);

    const order = await loadPot();
    expect(order.status).toBe("CONFIRMED");
    expect(order.payments.map((p) => p.amount_idr)).toEqual([51500]);
    expect(order.schedules).toHaveLength(1);
    const orange = await db.filament.findFirstOrThrow({
      where: { color_name: "Oranye" },
    });
    expect(Number(orange.reserved_grams)).toBeCloseTo(146.6, 0);
  });

  it("sisa DP dipotong harga akhir, lalu barang baru bisa diambil setelah lunas", async () => {
    await pay("DOWN_PAYMENT");
    await print(127.5, 404);

    const order = await loadPot();
    expect(order.status).toBe("READY");
    expect(order.quotations[0].final_price_idr).toBe(70500);
    expect(order.refund).toBeNull();
    await expect(handOverOrder(order.id)).rejects.toThrow(/belum dibayar/);

    const { payment_id } = await checkout("BALANCE");
    const balance = await db.payment.findUniqueOrThrow({
      where: { id: payment_id },
    });
    expect(balance.amount_idr).toBe(70500 - 51500);
    await applyPaymentResult(payment_id, "PAID", "simulasi");
    await handOverOrder(order.id);
    expect((await loadPot()).status).toBe("COMPLETED");
  });

  it("pemakaian berlebih tidak menaikkan harga", async () => {
    await pay("FULL");
    await print(400, 2000);
    const order = await loadPot();
    expect(order.quotations[0].final_price_idr).toBe(103000);
    expect(order.refund).toBeNull();
    const orange = await db.filament.findFirstOrThrow({
      where: { color_name: "Oranye" },
    });
    expect(Number(orange.stock_grams)).toBe(600);
    expect(Number(orange.reserved_grams)).toBe(0);
  });

  it("selisih bayar lunas dan bayar dobel dikembalikan", async () => {
    const first = await checkout("DOWN_PAYMENT");
    const second = await checkout("FULL");
    expect(second.payment_id).not.toBe(first.payment_id);
    // Tautan lama yang sudah diganti ternyata tetap dibayar.
    await applyPaymentResult(first.payment_id, "PAID", "simulasi");
    await applyPaymentResult(second.payment_id, "PAID", "simulasi");
    await print(127.5, 404);

    const { refund } = await loadPot();
    expect(refund?.amount_idr).toBe(51500 + 103000 - 70500);
    expect(refund?.status).toBe("AWAITING_BUYER");
  });

  it("tagihan yang sama dipakai ulang dan tidak bisa dibuat setelah lunas", async () => {
    const a = await checkout("FULL");
    const b = await checkout("FULL");
    expect(b.payment_id).toBe(a.payment_id);
    await applyPaymentResult(a.payment_id, "PAID", "simulasi");
    await expect(checkout("FULL")).rejects.toThrow(/sudah dibayar/);
  });

  it("menolak pembayaran bila stok habis, tetapi uang yang telanjur masuk tercatat", async () => {
    const { payment_id } = await checkout("FULL");
    await db.filament.updateMany({
      where: { color_name: "Oranye" },
      data: { stock_grams: 10 },
    });
    await expect(checkout("DOWN_PAYMENT")).rejects.toThrow(/habis/);
    await applyPaymentResult(payment_id, "PAID", "simulasi");
    const order = await loadPot();
    expect(order.status).toBe("CONFIRMED");
    expect(order.payments.some((p) => p.status === "PAID")).toBe(true);
    expect(order.schedules).toHaveLength(0);
  });

  it("penjual hanya bisa menurunkan harga maksimal", async () => {
    const draft = await db.quotation.findUniqueOrThrow({
      where: { quotation_code: "QT-2026-0002" },
    });
    await expect(
      editPendingQuotation(draft.id, { max_price_idr: draft.price_ceiling_idr + 1 })
    ).rejects.toThrow(/tidak boleh melewati/);
    const lowered = await editPendingQuotation(draft.id, {
      max_price_idr: 70000,
    });
    expect(lowered.max_price_idr).toBe(70000);
    // Penjaga terakhir ada di database.
    await expect(
      db.quotation.update({
        where: { id: draft.id },
        data: { max_price_idr: draft.price_ceiling_idr + 1 },
      })
    ).rejects.toThrow(/price_never_above_ceiling/);
  });

  it("komponen harga hanya bisa menurunkan, dan biaya persiapan ada batasnya", async () => {
    const draft = await db.quotation.findUniqueOrThrow({
      where: { quotation_code: "QT-2026-0002" },
    });
    const parts = {
      filament: 20000,
      electricity: 1000,
      machine_depreciation: 10000,
      setup: 5000,
      labor_post_processing: 0,
      failure_buffer: 2000,
      margin: 12000,
    };
    await expect(
      editPendingQuotation(draft.id, {
        price_components: { ...parts, margin: draft.price_ceiling_idr },
      })
    ).rejects.toThrow(/tidak boleh melewati hitungan agen/);
    const edited = await editPendingQuotation(draft.id, {
      price_components: parts,
    });
    expect(edited.max_price_idr).toBe(50000);
    await expect(
      editPendingQuotation(draft.id, { max_price_idr: 50001 })
    ).rejects.toThrow(/total komponen/);
    const after = await db.quotation.findUniqueOrThrow({
      where: { id: draft.id },
    });
    expect(after.price_ceiling_idr).toBe(draft.price_ceiling_idr);

    await pay("FULL");
    const { id } = await loadPot();
    await startPrinting(id);
    await expect(
      finishPrinting(id, {
        filament_grams: 127.5,
        print_minutes: 404,
        setup_fee_idr: 7501,
      })
    ).rejects.toThrow(/paling tinggi/);
    await finishPrinting(id, {
      filament_grams: 127.5,
      print_minutes: 404,
      setup_fee_idr: 0,
    });
    // Tanpa biaya persiapan Rp5.000, harganya kembali Rp63.000.
    expect((await loadPot()).quotations[0].final_price_idr).toBe(63000);
  });

  it("akun yang mendaftar sendiri bertahan setelah data demo direset", async () => {
    const user = await db.user.create({
      data: {
        name: "Uji",
        email: "uji-reset@printflow.test",
        password_hash: "x",
        customer: { create: { name: "Uji", contact: "0800" } },
      },
    });
    await resetDemoData(db);
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.customer_id).toBe(user.customer_id);
    await db.user.delete({ where: { id: user.id } });
    await db.customer.delete({ where: { id: user.customer_id! } });
  });
});
