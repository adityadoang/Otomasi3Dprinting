"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatWibDateTime } from "@/lib/utils/time";

export type OrderListItem = {
  id: string;
  order_code: string;
  customer_name: string;
  material_code: string;
  color_name: string;
  quantity: number;
  deadline: string;
  status: string;
  latest_quotation_status: string | null;
};

export function OrderTable({ items }: { items: OrderListItem[] }) {
  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed bg-white p-8 text-center text-sm text-muted-foreground">
        Tidak ada pesanan pada filter status ini.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border bg-white shadow-xs">
      <Table>
        <TableHeader>
          <TableRow className="bg-slate-50/80">
            <TableHead>Kode</TableHead>
            <TableHead>Pelanggan</TableHead>
            <TableHead>Material</TableHead>
            <TableHead>Warna</TableHead>
            <TableHead className="text-right">Jumlah</TableHead>
            <TableHead>Deadline (WIB)</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Aksi</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id} className="hover:bg-slate-50/60">
              <TableCell className="font-mono text-xs font-semibold text-slate-900">
                <Link
                  href={`/orders/${item.id}`}
                  className="hover:text-sky-700 hover:underline"
                >
                  {item.order_code}
                </Link>
              </TableCell>
              <TableCell className="text-sm">{item.customer_name}</TableCell>
              <TableCell className="font-mono text-xs">
                {item.material_code}
              </TableCell>
              <TableCell className="text-sm">{item.color_name}</TableCell>
              <TableCell className="text-right font-mono text-sm">
                {item.quantity} pcs
              </TableCell>
              <TableCell className="text-xs text-slate-600">
                {formatWibDateTime(item.deadline)}
              </TableCell>
              <TableCell>
                <StatusBadge status={item.status} />
              </TableCell>
              <TableCell className="text-right">
                <Link
                  href={`/orders/${item.id}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
                >
                  <span>Detail</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
