import { cn } from "@/lib/utils";

/** Tiga lapisan cetak; yang teratas belum selesai. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 20 16" className="h-4 w-5" aria-hidden>
        <rect width="10" height="4" rx="2" className="fill-brand" />
        <rect y="6" width="20" height="4" rx="2" className="fill-ink" />
        <rect y="12" width="20" height="4" rx="2" className="fill-ink" />
      </svg>
      <span className="text-lg font-semibold tracking-tight">PrintFlow</span>
    </span>
  );
}
