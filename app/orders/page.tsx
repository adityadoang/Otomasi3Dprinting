import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BuyerOrderList } from "@/components/buyer/BuyerOrderList";
import { OrdersDashboard } from "@/components/orders/OrdersDashboard";
import { requirePageUser } from "@/lib/auth/current-user";
import { findOrderIdByCode, listBuyerOrders, listOrders } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pesanan" };

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    code?: string | string[];
    tampil?: string | string[];
  }>;
}) {
  const { code: rawCode, tampil } = await searchParams;
  const code = (Array.isArray(rawCode) ? rawCode[0] : rawCode)
    ?.trim()
    .slice(0, 20);
  const user = await requirePageUser(
    code ? `/orders?code=${encodeURIComponent(code)}` : "/orders",
  );
  const isSeller = user.role === "SELLER";

  if (code && (isSeller || user.customer_id)) {
    const id = await findOrderIdByCode(
      code,
      isSeller ? undefined : user.customer_id!,
    );
    if (id) {
      redirect(`/orders/${id}`);
    }
  }

  if (isSeller) {
    const { items } = await listOrders();
    return (
      <OrdersDashboard
        items={items}
        notice={code ? `Pesanan ${code} tidak ditemukan.` : null}
      />
    );
  }
  return (
    <BuyerOrderList
      orders={user.customer_id ? await listBuyerOrders(user.customer_id) : []}
      filter={typeof tampil === "string" ? tampil : "semua"}
      notice={code ? `Pesanan ${code} tidak ada di akunmu.` : null}
    />
  );
}
