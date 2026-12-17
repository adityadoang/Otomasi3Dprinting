import { OrderForm, type CustomerOption } from "@/components/orders/OrderForm";
import { listCustomers } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function NewOrderPage() {
  let customers: CustomerOption[] = [];
  let dbError = false;

  try {
    customers = await listCustomers();
  } catch {
    dbError = true;
  }

  return (
    <div className="space-y-4">
      {dbError && (
        <div className="mx-auto max-w-2xl rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Database belum terhubung sehingga daftar pelanggan sintetis belum dapat dimuat.
        </div>
      )}
      <OrderForm customers={customers} />
    </div>
  );
}
