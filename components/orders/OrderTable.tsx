import Link from "next/link";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
import { ColorDot } from "@/components/shared/ui";
import { MATERIAL_LABEL } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import { formatWibDay } from "@/lib/utils/time";

export type OrderListItem = {
  id: string;
  order_code: string;
  title: string;
  customer_name: string;
  material_code: string;
  color_name: string;
  color_hex: string | null;
  quantity: number;
  price_idr: number | null;
  payment: string | null;
  deadline: string;
  status: string;
};

export function OrderTable({ items }: { items: OrderListItem[] }) {
  if (items.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-ink-soft">
        Tidak ada pesanan yang cocok.
      </p>
    );
  }

  return (
    <>
      <ul className="xl:hidden">
        {items.map((item) => (
          <li key={item.id} className="border-t first:border-t-0">
            <Link href={`/orders/${item.id}`} className="block space-y-2 py-4">
              <span className="flex items-baseline justify-between gap-3 text-sm font-medium">
                <span className="min-w-0 truncate">{item.title}</span>
                {item.price_idr === null ? (
                  <span className="font-normal text-ink-soft">Belum ada</span>
                ) : (
                  formatIdr(item.price_idr)
                )}
              </span>
              <span className="block text-xs text-ink-soft">
                {item.order_code}, {item.customer_name}
              </span>
              <span className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
                <span className="inline-flex items-center gap-2">
                  <ColorDot hex={item.color_hex} />
                  {MATERIAL_LABEL[item.material_code]} {item.color_name} ×
                  {item.quantity}, {formatWibDay(item.deadline)}
                </span>
                <StatusBadge status={item.status} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="relative -mx-5 overflow-x-auto px-5 max-xl:hidden sm:-mx-6 sm:px-6">
      <table className="w-full min-w-[56rem] text-sm">
        <thead>
          <tr className="text-left text-xs text-ink-soft [&>th]:py-2 [&>th]:pr-4 [&>th]:font-normal">
            <th>Pesanan</th>
            <th>Pembeli</th>
            <th>Bahan</th>
            <th className="text-right">Harga</th>
            <th>Pembayaran</th>
            <th>Dibutuhkan</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr
              key={item.id}
              className="relative border-t transition-colors hover:bg-neutral-50 [&>td]:py-3 [&>td]:pr-4"
            >
              <td>
                <Link
                  href={`/orders/${item.id}`}
                  className="font-medium after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-ink"
                >
                  {item.title}
                </Link>
                <p className="text-xs text-ink-soft">{item.order_code}</p>
              </td>
              <td className="text-neutral-600">{item.customer_name}</td>
              <td className="text-neutral-600">
                <span className="inline-flex items-center gap-2">
                  <ColorDot hex={item.color_hex} />
                  {MATERIAL_LABEL[item.material_code]} {item.color_name} ×
                  {item.quantity}
                </span>
              </td>
              <td className="text-right font-medium">
                {item.price_idr === null ? (
                  <span className="font-normal text-ink-soft">Belum ada</span>
                ) : (
                  formatIdr(item.price_idr)
                )}
              </td>
              <td className="text-neutral-600">{item.payment ?? "Belum"}</td>
              <td className="text-neutral-600">{formatWibDay(item.deadline)}</td>
              <td>
                <StatusBadge status={item.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}
