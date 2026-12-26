import { randomUUID } from "node:crypto";
import type { Payment, PaymentStatus } from "@prisma/client";
import { schedulePaidOrder } from "@/lib/critical-actions/schedule-order";
import { db } from "@/lib/db";
import { isDemoModeEnabled } from "@/lib/env";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { modelBox } from "@/lib/printers/fit";
import { serializable } from "@/lib/transaction";
import { downPaymentOf, paidTotal, reconcileRefund } from "./balance";
import { checkFulfillable } from "./fulfillment";
import {
  createSnapTransaction,
  fetchTransactionStatus,
  isMidtransConfigured,
} from "./midtrans";

const EXPIRY_MINUTES = 60;
// Setelah ini, tagihan tanpa tautan dianggap gagal dibuat.
const CREATING_GRACE_MS = 30_000;

function conflict(message: string) {
  return new AppError(ERROR_CODES.INVALID_STATE, message, 409);
}

function activeProvider(): "midtrans" | "simulation" {
  if (isMidtransConfigured()) {
    return "midtrans";
  }
  if (isDemoModeEnabled()) {
    return "simulation";
  }
  throw new AppError(
    ERROR_CODES.PAYMENT_UNAVAILABLE,
    "Pembayaran belum dikonfigurasi di server.",
    503
  );
}

export type CheckoutOption = "DOWN_PAYMENT" | "FULL" | "BALANCE";

/** Memakai ulang tagihan yang masih terbuka, atau mencatat tagihan baru. */
async function reservePayment(
  orderId: string,
  kind: CheckoutOption,
  provider: string
) {
  return serializable(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        payments: true,
        quotations: { where: { status: "SENT_READY" } },
      },
    });
    const quotation = order.quotations[0];
    let amount = 0;
    if (kind === "BALANCE") {
      if (order.status === "READY" && quotation?.final_price_idr != null) {
        amount = quotation.final_price_idr - paidTotal(order.payments);
      }
    } else if (order.status === "AWAITING_PAYMENT" && quotation) {
      amount =
        kind === "FULL"
          ? quotation.max_price_idr
          : downPaymentOf(quotation.max_price_idr);
    }
    if (amount <= 0) {
      throw conflict("Pesanan ini sudah dibayar atau belum siap dibayar.");
    }

    const now = Date.now();
    const open = order.payments.find((p) => p.status === "PENDING");
    if (open) {
      const reusable =
        open.redirect_url &&
        open.kind === kind &&
        open.amount_idr === amount &&
        open.provider === provider &&
        open.expires_at.getTime() > now + 60_000;
      if (reusable) {
        return open;
      }
      if (
        !open.redirect_url &&
        now - open.created_at.getTime() < CREATING_GRACE_MS
      ) {
        throw conflict("Tagihan sedang disiapkan. Coba lagi sebentar.");
      }
      await tx.payment.update({
        where: { id: open.id },
        data: { status: "CANCELLED" },
      });
    }

    const id = randomUUID();
    return tx.payment.create({
      data: {
        id,
        order_id: order.id,
        kind,
        amount_idr: amount,
        provider,
        provider_order_id: `${order.order_code}-${id.slice(0, 8)}`,
        expires_at: new Date(now + EXPIRY_MINUTES * 60_000),
      },
    });
  });
}

export async function createCheckout(input: {
  orderId: string;
  customerId: string;
  option: CheckoutOption;
  origin: string;
}): Promise<{ payment_id: string; redirect_url: string }> {
  const provider = activeProvider();
  const order = await db.order.findFirst({
    where: { id: input.orderId, customer_id: input.customerId },
    include: {
      model_file: { select: { geometry_metadata: true } },
      quotations: { where: { status: "SENT_READY" } },
    },
  });
  const quotation = order?.quotations[0];
  if (!order || !quotation) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Tagihan tidak ditemukan.", 404);
  }
  // Tagihan lama bisa saja sudah dibayar tanpa notifikasinya sampai.
  await syncOrderPayments(order.id);

  if (input.option !== "BALANCE" && order.status === "AWAITING_PAYMENT") {
    const { problem } = await checkFulfillable({
      ...quotation,
      max_filament_grams: Number(quotation.max_filament_grams),
      deadline: order.deadline,
      box: modelBox(order.model_file?.geometry_metadata),
    });
    if (problem) {
      throw conflict(problem);
    }
  }

  const payment = await reservePayment(order.id, input.option, provider);
  if (payment.redirect_url) {
    return { payment_id: payment.id, redirect_url: payment.redirect_url };
  }

  try {
    const redirectUrl =
      provider === "simulation"
        ? `/pay/${payment.id}`
        : await createSnapTransaction({
            providerOrderId: payment.provider_order_id,
            amountIdr: payment.amount_idr,
            finishUrl: `${input.origin}/orders/${order.id}`,
            expiryMinutes: EXPIRY_MINUTES,
          });
    await db.payment.update({
      where: { id: payment.id },
      data: { redirect_url: redirectUrl },
    });
    return { payment_id: payment.id, redirect_url: redirectUrl };
  } catch (err: unknown) {
    await db.payment.update({
      where: { id: payment.id },
      data: { status: "FAILED" },
    });
    throw err;
  }
}

/** Menerapkan hasil dari penyedia pembayaran. Aman dipanggil berulang kali. */
export async function applyPaymentResult(
  paymentId: string,
  status: PaymentStatus,
  method: string | null
) {
  const orderId = await serializable(async (tx) => {
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { order: { select: { status: true } } },
    });
    if (payment.status === "PAID") {
      return payment.order_id;
    }
    if (status === "PAID") {
      // Tagihan yang sudah diganti pun tetap dicatat bila uangnya masuk.
      await tx.payment.update({
        where: { id: paymentId },
        data: { status, method, paid_at: new Date() },
      });
      if (payment.order.status === "AWAITING_PAYMENT") {
        await tx.order.update({
          where: { id: payment.order_id },
          data: { status: "CONFIRMED" },
        });
      }
      await reconcileRefund(tx, payment.order_id);
    } else if (payment.status === "PENDING") {
      await tx.payment.update({ where: { id: paymentId }, data: { status } });
    }
    return payment.order_id;
  });
  await scheduleIfPaid(orderId);
}

/** Kegagalan menjadwalkan tidak boleh membatalkan catatan pembayaran. */
async function scheduleIfPaid(orderId: string) {
  const waiting = await db.order.count({
    where: { id: orderId, status: "CONFIRMED", schedules: { none: {} } },
  });
  if (waiting === 0) {
    return;
  }
  try {
    await schedulePaidOrder(orderId);
  } catch (err: unknown) {
    console.error(`Pesanan ${orderId} dibayar tetapi belum terjadwal:`, err);
  }
}

/** Status selalu dibaca dari Midtrans, bukan dari isi notifikasi. */
export async function syncPayment(payment: Payment) {
  if (payment.provider === "midtrans" && payment.redirect_url) {
    const remote = await fetchTransactionStatus(payment.provider_order_id);
    if (remote.status === "PAID" && remote.amountIdr !== payment.amount_idr) {
      console.error(`Jumlah pembayaran ${payment.id} tidak cocok.`);
      return;
    }
    if (remote.status) {
      await applyPaymentResult(payment.id, remote.status, remote.method);
      return;
    }
  }
  if (payment.status === "PENDING" && payment.expires_at < new Date()) {
    await applyPaymentResult(payment.id, "EXPIRED", null);
  }
}

export async function syncOrderPayments(orderId: string) {
  const open = await db.payment.findMany({
    where: { order_id: orderId, status: "PENDING" },
  });
  for (const payment of open) {
    await syncPayment(payment);
  }
  await scheduleIfPaid(orderId);
}
