"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const STATUS_STYLE_MAP: Record<
  string,
  { label: string; className: string }
> = {
  DRAFT: {
    label: "Draf",
    className: "bg-slate-100 text-slate-700 border-slate-200",
  },
  PROCESSING: {
    label: "Diproses Agen",
    className: "bg-sky-100 text-sky-800 border-sky-200",
  },
  RUNNING: {
    label: "Berjalan",
    className: "bg-sky-100 text-sky-800 border-sky-200",
  },
  AWAITING_APPROVAL: {
    label: "Menunggu Persetujuan",
    className: "bg-violet-100 text-violet-800 border-violet-200",
  },
  PENDING_APPROVAL: {
    label: "Menunggu Persetujuan",
    className: "bg-violet-100 text-violet-800 border-violet-200",
  },
  CONFIRMED: {
    label: "Dikonfirmasi",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  APPROVED: {
    label: "Disetujui",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  SENT_READY: {
    label: "Siap Dikirim",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  COMPLETED: {
    label: "Selesai",
    className: "bg-green-100 text-green-800 border-green-200",
  },
  NEEDS_REVISION: {
    label: "Perlu Revisi",
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  REJECTED: {
    label: "Ditolak",
    className: "bg-red-100 text-red-800 border-red-200",
  },
  FAILED: {
    label: "Gagal",
    className: "bg-red-100 text-red-800 border-red-200",
  },
  CANCELLED: {
    label: "Dibatalkan",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
  RESERVED: {
    label: "Slot Terkunci",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const config = STATUS_STYLE_MAP[status] ?? {
    label: status,
    className: "bg-slate-100 text-slate-700 border-slate-200",
  };

  return (
    <Badge
      variant="outline"
      className={cn("font-medium whitespace-nowrap", config.className, className)}
    >
      {config.label}
    </Badge>
  );
}
