import { notFound } from "next/navigation";
import { DemoConsole } from "@/components/demo/DemoConsole";
import { isDemoModeEnabled } from "@/lib/env";
import { getDemoOrderOverview } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DemoPage() {
  if (!isDemoModeEnabled()) {
    notFound();
  }

  let demoOrderId: string | null = null;
  let demoOrderCode = "ORD-2026-0002";

  try {
    const order = await getDemoOrderOverview();
    if (order) {
      demoOrderId = order.id;
      demoOrderCode = order.order_code;
    }
  } catch {
    // Allow page to render even if DB isn't seeded yet
  }

  return (
    <DemoConsole demoOrderId={demoOrderId} demoOrderCode={demoOrderCode} />
  );
}
