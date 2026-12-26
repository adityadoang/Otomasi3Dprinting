import type { Metadata } from "next";
import { PricingSettingsForm } from "@/components/seller/PricingSettingsForm";
import { requireSellerPage } from "@/lib/auth/require-seller-page";
import { loadPricingSettings } from "@/lib/pricing/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pengaturan harga" };

export default async function PricingPage() {
  await requireSellerPage("/pricing");
  return <PricingSettingsForm initial={await loadPricingSettings()} />;
}
