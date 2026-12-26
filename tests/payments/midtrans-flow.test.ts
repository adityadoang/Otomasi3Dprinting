import { createServer } from "node:http";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Midtrans tiruan. Alamatnya dibaca saat modul dimuat, jadi diisi lebih dulu.
const { PORT, KEY } = vi.hoisted(() => {
  const PORT = 4021;
  const KEY = "SB-Mid-server-kunci-tiruan";
  process.env.MIDTRANS_SERVER_KEY = KEY;
  process.env.MIDTRANS_SNAP_URL = `http://127.0.0.1:${PORT}/snap/v1`;
  process.env.MIDTRANS_API_URL = `http://127.0.0.1:${PORT}/v2`;
  return { PORT, KEY };
});

import { POST as notify } from "@/app/api/payments/midtrans/notification/route";
import { db } from "@/lib/db";
import { resetDemoData } from "@/lib/demo/seed-data";
import { cancelOwnOrder } from "@/lib/orders/reject-order";
import { createCheckout, syncOrderPayments } from "@/lib/payments/service";

const dbUrl = process.env.DATABASE_URL ?? "";
const describeWithDb =
  dbUrl.length > 0 && !dbUrl.includes("user:password@")
    ? describe
    : describe.skip;

type Snap = {
  transaction_details: { order_id: string; gross_amount: number };
};

describeWithDb("Alur Midtrans dengan server tiruan", () => {
  let down = false;
  let bills: Snap[] = [];
  const auth = new Set<string | undefined>();
  const statuses = new Map<string, Record<string, unknown>>();

  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      auth.add(req.headers.authorization);
      const reply = (code: number, body: unknown) => {
        res.writeHead(code, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      if (down) {
        res.writeHead(503, { "content-type": "text/html" });
        res.end("<html>Service Unavailable</html>");
      } else if (req.url === "/snap/v1/transactions") {
        bills.push(JSON.parse(raw));
        reply(201, { token: "t", redirect_url: `https://snap.test/${bills.length}` });
      } else {
        const id = decodeURIComponent(req.url!.split("/")[2]);
        const known = statuses.get(id);
        reply(
          200,
          known
            ? { status_code: "200", order_id: id, ...known }
            : { status_code: "404", status_message: "Transaction doesn't exist." }
        );
      }
    });
  });

  beforeAll(
    () => new Promise<void>((done) => server.listen(PORT, "127.0.0.1", done))
  );
  beforeEach(async () => {
    down = false;
    bills = [];
    statuses.clear();
    await resetDemoData(db);
    await db.filament.updateMany({ data: { reserved_grams: 0 } });
  });
  afterAll(async () => {
    await resetDemoData(db);
    server.close();
  });

  const load = () =>
    db.order.findUniqueOrThrow({
      where: { order_code: "ORD-2026-0005" },
      include: {
        payments: { orderBy: { created_at: "asc" } },
        refund: true,
        schedules: true,
      },
    });

  async function checkout(option: "FULL" | "DOWN_PAYMENT" = "FULL") {
    const order = await load();
    return createCheckout({
      orderId: order.id,
      customerId: order.customer_id,
      option,
      origin: "http://localhost",
    });
  }

  /** Status yang akan dijawab Midtrans, dengan jumlah bergaya "10000.00". */
  function setStatus(transaction_status: string, bill = bills.at(-1)!, amount?: number) {
    const { order_id, gross_amount } = bill.transaction_details;
    statuses.set(order_id, {
      transaction_status,
      payment_type: "qris",
      gross_amount: `${amount ?? gross_amount}.00`,
    });
  }

  const sendNotification = (bill = bills.at(-1)!) =>
    notify(
      new NextRequest("http://localhost/api/payments/midtrans/notification", {
        method: "POST",
        body: JSON.stringify({
          order_id: bill.transaction_details.order_id,
          transaction_status: "settlement",
        }),
      })
    );

  it("tagihan memuat jumlah yang benar tanpa data diri pembeli", async () => {
    const { redirect_url } = await checkout();
    const [payment] = (await load()).payments;
    expect(redirect_url).toBe("https://snap.test/1");
    expect(bills[0].transaction_details).toEqual({
      order_id: payment.provider_order_id,
      gross_amount: payment.amount_idr,
    });
    expect(Object.keys(bills[0]).sort()).toEqual([
      "callbacks",
      "credit_card",
      "expiry",
      "transaction_details",
    ]);
    expect([...auth]).toEqual([
      `Basic ${Buffer.from(`${KEY}:`).toString("base64")}`,
    ]);

    // Menekan bayar dua kali memakai tagihan yang sama.
    await checkout();
    expect(bills).toHaveLength(1);
  });

  it("lunas lewat notifikasi, juga bila dikirim berkali-kali bersamaan", async () => {
    await checkout();
    setStatus("settlement");
    const replies = await Promise.all([1, 2, 3].map(() => sendNotification()));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200]);
    const order = await load();
    expect(order.status).toBe("CONFIRMED");
    expect(order.payments.map((p) => [p.status, p.method])).toEqual([
      ["PAID", "qris"],
    ]);
    expect(order.schedules).toHaveLength(1);
    expect(order.refund).toBeNull();
  });

  it("notifikasi palsu dan jumlah yang tidak cocok tidak melunasi", async () => {
    await checkout();
    await sendNotification();
    expect((await load()).status).toBe("AWAITING_PAYMENT");
    setStatus("pending");
    await sendNotification();
    expect((await load()).status).toBe("AWAITING_PAYMENT");
    setStatus("settlement", bills[0], 1);
    await sendNotification();
    expect((await load()).status).toBe("AWAITING_PAYMENT");
  });

  it("notifikasi tidak sampai: status terbaca saat halaman dibuka", async () => {
    await checkout();
    setStatus("settlement");
    await syncOrderPayments((await load()).id);
    expect((await load()).status).toBe("CONFIRMED");
  });

  it("ditolak bank belum final, kedaluwarsa bisa ditagih ulang", async () => {
    await checkout();
    setStatus("deny");
    await sendNotification();
    expect((await load()).payments[0].status).toBe("PENDING");
    setStatus("expire");
    await sendNotification();
    expect((await load()).payments[0].status).toBe("EXPIRED");

    await checkout();
    expect(bills).toHaveLength(2);
    setStatus("settlement");
    await sendNotification();
    expect((await load()).status).toBe("CONFIRMED");
  });

  it("Midtrans mati: tagihan bisa dicoba lagi dan notifikasi diminta ulang", async () => {
    down = true;
    await expect(checkout()).rejects.toMatchObject({ statusCode: 502 });
    expect((await load()).payments[0].status).toBe("FAILED");

    down = false;
    await checkout();
    setStatus("settlement");
    down = true;
    expect((await sendNotification()).status).toBe(502);
    expect((await load()).status).toBe("AWAITING_PAYMENT");
    down = false;
    expect((await sendNotification()).status).toBe(200);
    expect((await load()).status).toBe("CONFIRMED");
  });

  it("dua tagihan terbayar: keduanya tercatat, jadwalnya tetap satu", async () => {
    await checkout("DOWN_PAYMENT");
    await checkout("FULL");
    expect(bills).toHaveLength(2);
    setStatus("settlement", bills[1]);
    await sendNotification(bills[1]);
    setStatus("settlement", bills[0]);
    await sendNotification(bills[0]);
    const order = await load();
    expect(order.payments.map((p) => p.status)).toEqual(["PAID", "PAID"]);
    const seen = await db.quotation.findFirstOrThrow({
      where: { order_id: order.id, status: "SENT_READY" },
    });
    expect(
      order.payments.reduce((sum, p) => sum + p.amount_idr, 0)
    ).toBeGreaterThan(seen.max_price_idr);
    expect(order.schedules).toHaveLength(1);
  });

  it("dibayar setelah pesanan dibatalkan: uangnya dikembalikan penuh", async () => {
    await checkout();
    const order = await load();
    await cancelOwnOrder(order.id, order.customer_id);
    setStatus("settlement");
    await sendNotification();
    const late = await load();
    expect(late.status).toBe("CANCELLED");
    expect(late.schedules).toHaveLength(0);
    expect(late.refund?.amount_idr).toBe(late.payments[0].amount_idr);
  });
});
