import { OrdersDashboard } from "@/components/orders/OrdersDashboard";
import type { OrderListItem } from "@/components/orders/OrderTable";
import { listOrders } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initialItems: OrderListItem[] = [];
  let dbError = false;

  try {
    const res = await listOrders();
    initialItems = res.items;
  } catch {
    dbError = true;
  }

  return (
    <div className="space-y-4">
      {dbError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Koneksi database belum tersedia. Pastikan <code>DATABASE_URL</code> telah dikonfigurasi di <code>.env.local</code>, migrasi telah dijalankan, dan seed telah diisi.
        </div>
      )}
      <OrdersDashboard initialItems={initialItems} />
    </div>
  );
}
