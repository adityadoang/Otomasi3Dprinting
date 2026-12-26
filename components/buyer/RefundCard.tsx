"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/post-json";
import type { BuyerOrderDetail } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { formatIdr } from "@/lib/utils/money";
import { FormError, Panel, pillPrimary } from "@/components/shared/ui";

const FIELDS = [
  { name: "bank_name", label: "Bank atau dompet digital", inputMode: "text" },
  { name: "account_no", label: "Nomor rekening", inputMode: "numeric" },
  { name: "holder_name", label: "Atas nama", inputMode: "text" },
] as const;

export function RefundCard({
  orderId,
  refund,
  finalPrice,
  paid,
  cancelled,
}: {
  orderId: string;
  refund: NonNullable<BuyerOrderDetail["refund"]>;
  finalPrice: number;
  paid: number;
  cancelled: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await postJson(
        `/api/orders/${orderId}/refund`,
        Object.fromEntries(new FormData(event.currentTarget)),
      );
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="space-y-6">
      <div>
        <h2 className="font-semibold">Kembalian untukmu</h2>
        <p className="mt-1 text-4xl font-semibold tabular-nums sm:text-5xl">
          {formatIdr(refund.amount_idr)}
        </p>
        {cancelled && (
          <p className="mt-2 text-sm text-neutral-600">
            Pesanannya dibatalkan, jadi semua yang sudah kamu bayar
            dikembalikan.
          </p>
        )}
      </div>
      {!cancelled && (
      <div>
        <div className="flex h-6 gap-1" aria-hidden>
          <div
            className="rounded-md bg-neutral-900"
            style={{ width: `${(finalPrice / paid) * 100}%` }}
          />
          <div className="flex-1 rounded-md bg-emerald-300" />
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs">
          <span className="font-medium">
            Harga akhir {formatIdr(finalPrice)}
          </span>
          <span className="text-neutral-600">Dibayar {formatIdr(paid)}</span>
        </div>
      </div>
      )}
      {refund.status === "AWAITING_BUYER" ? (
        <form onSubmit={approve} className="space-y-4">
          {FIELDS.map((field) => (
            <div key={field.name} className="space-y-1.5">
              <Label htmlFor={field.name}>{field.label}</Label>
              <Input
                id={field.name}
                name={field.name}
                inputMode={field.inputMode}
                required
                className="h-11"
              />
            </div>
          ))}
          <FormError message={error} />
          <button
            type="submit"
            disabled={busy}
            className={cn(pillPrimary, "w-full")}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Setujui pengembalian
          </button>
        </form>
      ) : (
        <p className="rounded-xl bg-neutral-100 p-4 text-sm">
          {refund.status === "SENT" ? "Sudah dikirim" : "Akan dikirim penjual"}{" "}
          ke {refund.bank_name}, rekening berakhiran {refund.account_hint}
        </p>
      )}
    </Panel>
  );
}
