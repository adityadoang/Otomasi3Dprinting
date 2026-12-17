import type { Metadata } from "next";
import { PricingSettingsForm } from "@/components/seller/PricingSettingsForm";
import { PageHeader } from "@/components/shared/ui";
import { requireSellerPage } from "@/lib/auth/require-seller-page";
import { loadPricingSettings } from "@/lib/pricing/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pengaturan harga" };

export default async function SettingsPage() {
  await requireSellerPage("/settings");
  const initialSettings = await loadPricingSettings();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan harga"
        description="Ubah bobot tarif listrik, penyusutan mesin, margin, cadangan, dan biaya finishing."
      />
      <PricingSettingsForm initialSettings={initialSettings} />
    </div>
  );
}
