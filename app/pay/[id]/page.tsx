import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SimulatedPayment } from "@/components/buyer/SimulatedPayment";
import { requirePageUser } from "@/lib/auth/current-user";
import { db } from "@/lib/db";
import { PAYMENT_LABEL } from "@/lib/utils/labels";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Simulasi pembayaran" };

export default async function SimulatedPaymentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requirePageUser(`/pay/${id}`);
  if (!user.customer_id || !z.string().uuid().safeParse(id).success) {
    notFound();
  }
  const payment = await db.payment.findFirst({
    where: {
      id,
      provider: "simulation",
      order: { customer_id: user.customer_id },
    },
    include: { order: { select: { order_code: true } } },
  });
  if (!payment) {
    notFound();
  }
  return (
    <SimulatedPayment
      paymentId={payment.id}
      orderId={payment.order_id}
      orderCode={payment.order.order_code}
      label={PAYMENT_LABEL[payment.kind]}
      amount={payment.amount_idr}
      open={payment.status === "PENDING" && payment.expires_at > new Date()}
    />
  );
}
