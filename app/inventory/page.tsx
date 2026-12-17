import type { Metadata } from "next";
import { InventoryView } from "@/components/seller/InventoryView";
import { requireSellerPage } from "@/lib/auth/require-seller-page";
import { REFILL_LIMIT_GRAMS } from "@/lib/inventory/filaments";
import { listFilaments } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stok filamen" };

export default async function InventoryPage() {
  await requireSellerPage("/inventory");
  return (
    <InventoryView items={await listFilaments()} limit={REFILL_LIMIT_GRAMS} />
  );
}
