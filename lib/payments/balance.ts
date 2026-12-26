import type { PaymentStatus, Prisma } from "@prisma/client";

export function paidTotal(
  payments: { status: PaymentStatus; amount_idr: number }[]
): number {
  return payments
    .filter((p) => p.status === "PAID")
    .reduce((sum, p) => sum + p.amount_idr, 0);
}

export function downPaymentOf(maxPriceIdr: number): number {
  return Math.ceil(maxPriceIdr / 2);
}

/**
 * Mencatat kembalian bila uang yang masuk melebihi harga akhir. Pesanan yang
 * dibatalkan mengembalikan semuanya.
 */
export async function reconcileRefund(
  tx: Prisma.TransactionClient,
  orderId: string
) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      payments: true,
      refund: true,
      quotations: { where: { status: "SENT_READY" } },
    },
  });
  const finalPrice =
    order.status === "CANCELLED" ? 0 : order.quotations[0]?.final_price_idr;
  if (finalPrice == null) {
    return;
  }
  const excess = paidTotal(order.payments) - finalPrice;
  if (excess <= 0 || excess === order.refund?.amount_idr) {
    return;
  }
  // Belum ditransfer: rekeningnya sudah disetujui, cukup jumlahnya yang ikut.
  if (order.refund?.status === "SENT") {
    console.error(
      `Pesanan ${order.order_code} menerima uang lebih setelah kembalian ditransfer.`
    );
    return;
  }
  await tx.refund.upsert({
    where: { order_id: orderId },
    create: { order_id: orderId, amount_idr: excess },
    update: { amount_idr: excess },
  });
}
