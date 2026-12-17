import { cn } from "@/lib/utils";

const TONE = {
  blue: "bg-blue-100 text-blue-800",
  yellow: "bg-amber-100 text-amber-900",
  green: "bg-green-100 text-green-800",
  red: "bg-red-100 text-red-700",
  gray: "bg-neutral-200 text-neutral-700",
};

const STATUS: Record<string, [label: string, tone: keyof typeof TONE]> = {
  DRAFT: ["Belum dihitung", "gray"],
  PROCESSING: ["Dihitung agen", "blue"],
  RUNNING: ["Berjalan", "blue"],
  AWAITING_APPROVAL: ["Menunggu persetujuan", "yellow"],
  PENDING_APPROVAL: ["Menunggu persetujuan", "yellow"],
  AWAITING_PAYMENT: ["Menunggu pembayaran", "yellow"],
  CONFIRMED: ["Mengantre", "blue"],
  RESERVED: ["Mengantre", "blue"],
  PRINTING: ["Sedang dicetak", "blue"],
  READY: ["Siap diambil", "green"],
  APPROVED: ["Disetujui", "green"],
  SENT_READY: ["Tagihan terkirim", "green"],
  COMPLETED: ["Selesai", "green"],
  DONE: ["Selesai dicetak", "green"],
  NEEDS_REVISION: ["Perlu diubah", "yellow"],
  REJECTED: ["Ditolak", "red"],
  FAILED: ["Gagal", "red"],
  CANCELLED: ["Dibatalkan", "gray"],
};

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const [label, tone] = STATUS[status] ?? [status, "gray" as const];
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-lg px-2 text-xs font-medium whitespace-nowrap",
        TONE[tone],
        className
      )}
    >
      {label}
    </span>
  );
}
