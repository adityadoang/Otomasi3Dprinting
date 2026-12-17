import type { Prisma } from "@prisma/client";

export async function markQuotationSentReady(
  tx: Prisma.TransactionClient,
  quotationId: string,
  orderId: string,
  approvedBy: string
) {
  const approvedAt = new Date();

  const updatedQuotation = await tx.quotation.update({
    where: { id: quotationId },
    data: {
      status: "SENT_READY",
      approved_by: approvedBy,
      approved_at: approvedAt,
    },
  });

  const updatedOrder = await tx.order.update({
    where: { id: orderId },
    data: {
      status: "AWAITING_PAYMENT",
    },
  });

  return {
    quotation: updatedQuotation,
    order: updatedOrder,
    approvedAt,
  };
}
