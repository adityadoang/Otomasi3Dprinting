import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoConsole } from "@/components/demo/DemoConsole";
import { requireSellerPage } from "@/lib/auth/require-seller-page";
import { isDemoModeEnabled } from "@/lib/env";
import { getDemoOverview } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demo" };

export default async function DemoPage() {
  if (!isDemoModeEnabled()) {
    notFound();
  }
  await requireSellerPage("/demo");
  const { order, registered_orders } = await getDemoOverview();
  return (
    <DemoConsole
      demoOrderId={order?.id ?? null}
      demoOrderCode={order?.order_code ?? "ORD-2026-0002"}
      registeredOrders={registered_orders}
    />
  );
}
