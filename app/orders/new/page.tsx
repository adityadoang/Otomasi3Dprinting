import type { Metadata } from "next";
import { OrderForm } from "@/components/orders/OrderForm";
import { requirePageUser } from "@/lib/auth/current-user";
import { forSeller } from "@/lib/customers/privacy";
import { listReadyPrinters } from "@/lib/printers/service";
import { listCustomers, listFilamentOptions } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pesan cetakan" };

export default async function NewOrderPage() {
  const user = await requirePageUser("/orders/new");
  const isSeller = user.role === "SELLER";
  const [customers, filaments, readyPrinters] = await Promise.all([
    listCustomers(),
    listFilamentOptions(),
    listReadyPrinters(),
  ]);
  return (
    <OrderForm
      customers={
        isSeller
          ? customers.map(forSeller)
          : customers.filter((c) => c.id === user.customer_id)
      }
      filaments={filaments}
      readyPrinters={readyPrinters}
      email={user.email}
      isSeller={isSeller}
    />
  );
}
