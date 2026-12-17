import type { Metadata } from "next";
import { OrderForm } from "@/components/orders/OrderForm";
import { requirePageUser } from "@/lib/auth/current-user";
import { listCustomers, listFilaments } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pesan cetakan" };

export default async function NewOrderPage() {
  const user = await requirePageUser("/orders/new");
  const isSeller = user.role === "SELLER";
  const [customers, filaments] = await Promise.all([
    listCustomers(),
    listFilaments(),
  ]);
  return (
    <OrderForm
      customers={
        isSeller
          ? customers
          : customers.filter((c) => c.id === user.customer_id)
      }
      filaments={filaments}
      email={user.email}
      isSeller={isSeller}
    />
  );
}
