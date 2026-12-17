import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DemoConsole } from "@/components/demo/DemoConsole";
import { requireSellerPage } from "@/lib/auth/require-seller-page";
import { isDemoModeEnabled } from "@/lib/env";
import { getDemoOrderOverview } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demo" };

export default async function DemoPage() {
  if (!isDemoModeEnabled()) {
    notFound();
  }
  await requireSellerPage("/demo");
  const order = await getDemoOrderOverview();
  return (
    <DemoConsole
      demoOrderId={order?.id ?? null}
      demoOrderCode={order?.order_code ?? "ORD-2026-0002"}
    />
  );
}
