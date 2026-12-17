import { notFound } from "next/navigation";
import { OrderDetailWorkspace } from "@/components/orders/OrderDetailWorkspace";
import { BuyerOrderView } from "@/components/orders/BuyerOrderView";
import { requireCustomerId, requirePageUser } from "@/lib/auth/current-user";
import { AppError } from "@/lib/errors";
import { isMidtransConfigured } from "@/lib/payments/midtrans";
import { getBuyerOrderDetail, getOrderDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ runId?: string }>;
}) {
  const { id } = await params;
  const { runId } = await searchParams;

  const user = await requirePageUser(`/orders/${id}`);

  try {
    if (user.role !== "SELLER") {
      const buyerOrder = await getBuyerOrderDetail(id, requireCustomerId(user));
      return (
        <BuyerOrderView
          order={buyerOrder}
          simulatedPayment={!isMidtransConfigured()}
        />
      );
    }
    const order = await getOrderDetail(id);
    return <OrderDetailWorkspace initialOrder={order} initialRunId={runId} />;
  } catch (err: unknown) {
    if (err instanceof AppError && err.statusCode === 404) {
      notFound();
    }
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Gagal memuat detail pesanan:{" "}
        {err instanceof Error ? err.message : "Database tidak tersedia."}
      </div>
    );
  }
}
