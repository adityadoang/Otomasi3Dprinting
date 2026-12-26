"use client";

import { AlertTriangle } from "lucide-react";
import { pillOutline } from "@/components/shared/ui";
import type {
  SlotConflict,
  SlotSuggestion,
} from "@/lib/scheduling/slot-conflict";
import { cn } from "@/lib/utils";
import { formatWibDateTime } from "@/lib/utils/time";

/** Pemberitahuan jam terpakai, dengan jam kosong yang bisa langsung dipilih. */
export function SlotConflictNotice({
  conflict,
  busy = false,
  onPick,
}: {
  conflict: SlotConflict;
  busy?: boolean;
  onPick: (slot: SlotSuggestion) => void;
}) {
  return (
    <div
      role="alert"
      className="space-y-3 rounded-xl bg-amber-100 p-3 text-sm text-amber-900"
    >
      <p className="flex gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          <strong className="font-semibold">Jam ini sudah terpakai.</strong>{" "}
          {conflict.printer_name} baru selesai{" "}
          {formatWibDateTime(conflict.busy_until)}.
        </span>
      </p>
      {conflict.suggestions.map((slot) => (
        <div key={slot.printer_id}>
          <button
            type="button"
            disabled={busy}
            onClick={() => onPick(slot)}
            className={cn(pillOutline, "h-auto w-full bg-white py-2 text-ink")}
          >
            Pakai {slot.printer_name}, {formatWibDateTime(slot.start)}
          </button>
          {slot.late && (
            <p className="mt-1 text-xs">
              Selesai {formatWibDateTime(slot.end)}, melewati tanggal yang
              diminta pembeli.
            </p>
          )}
        </div>
      ))}
      {conflict.suggestions.length === 0 && (
        <p>Tidak ada mesin lain yang cocok untuk pesanan ini.</p>
      )}
    </div>
  );
}
