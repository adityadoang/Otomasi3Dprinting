"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { postJson } from "@/lib/client/post-json";
import { cn } from "@/lib/utils";
import { formatIdr } from "@/lib/utils/money";
import { FormError, Panel, pillOutline, pillPrimary } from "@/components/shared/ui";

export function SimulatedPayment({
  paymentId,
  orderId,
  orderCode,
  label,
  amount,
  open,
}: {
  paymentId: string;
  orderId: string;
  orderCode: string;
  label: string;
  amount: number;
  open: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish(result: "PAID" | "FAILED") {
    setBusy(true);
    setError(null);
    try {
      await postJson(`/api/payments/${paymentId}/simulate`, { result });
      window.location.assign(`/orders/${orderId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Simulasi gagal.");
      setBusy(false);
    }
  }

  return (
    <Panel className="mx-auto mt-6 max-w-md space-y-6">
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Simulasi untuk demo. Tidak ada uang sungguhan yang berpindah.
      </p>
      <div>
        <h1 className="text-sm text-neutral-600">
          {label} untuk {orderCode}
        </h1>
        <p className="mt-1 text-4xl font-semibold tabular-nums">
          {formatIdr(amount)}
        </p>
      </div>
      <FormError message={error} />
      {open ? (
        <div className="space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => finish("PAID")}
            className={cn(pillPrimary, "w-full")}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Bayar sekarang
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => finish("FAILED")}
            className={cn(pillOutline, "w-full")}
          >
            Batalkan pembayaran
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm">Tagihan ini sudah tidak berlaku.</p>
          <Link
            href={`/orders/${orderId}`}
            className={cn(pillPrimary, "w-full")}
          >
            Kembali ke pesanan
          </Link>
        </div>
      )}
    </Panel>
  );
}
