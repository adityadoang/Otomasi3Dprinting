"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { postJson } from "@/lib/client/post-json";
import { cn } from "@/lib/utils";
import { formatIdr } from "@/lib/utils/money";
import { FormError, Panel, pillPrimary } from "@/components/shared/ui";

type Option = "DOWN_PAYMENT" | "FULL" | "BALANCE";

function PayButton({
  orderId,
  option,
  amount,
  disabled,
}: {
  orderId: string;
  option: Option;
  amount: number;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const { redirect_url } = await postJson<{ redirect_url: string }>(
        `/api/orders/${orderId}/payments`,
        { option },
      );
      window.location.assign(redirect_url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal membuat tagihan.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <FormError message={error} />
      <button
        type="button"
        onClick={pay}
        disabled={busy || disabled}
        className={cn(pillPrimary, "w-full")}
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {busy ? "Menyiapkan tagihan" : `Bayar ${formatIdr(amount)}`}
      </button>
    </div>
  );
}

export function FirstPaymentCard({
  orderId,
  maxPrice,
  downPayment,
  problem,
  simulated,
}: {
  orderId: string;
  maxPrice: number;
  downPayment: number;
  problem: string | null;
  simulated: boolean;
}) {
  const [option, setOption] = useState<"DOWN_PAYMENT" | "FULL">("DOWN_PAYMENT");
  const choices = [
    {
      value: "DOWN_PAYMENT" as const,
      title: "DP 50%",
      amount: downPayment,
      text: "Sisanya dibayar saat pesanan selesai, sudah dipotong kalau harga akhirnya turun",
    },
    {
      value: "FULL" as const,
      title: "Lunas",
      amount: maxPrice,
      text: "Kalau harga akhirnya turun, selisihnya dikembalikan setelah kamu konfirmasi",
    },
  ];

  return (
    <Panel className="space-y-6">
      <div>
        <h2 className="font-semibold">Harga maksimal</h2>
        <p className="mt-1 text-4xl font-semibold tabular-nums sm:text-5xl">
          {formatIdr(maxPrice)}
        </p>
        <p className="mt-2 text-sm text-neutral-600">
          Harga akhir bisa lebih murah, tidak bisa lebih mahal
        </p>
      </div>
      <fieldset className="space-y-3" disabled={Boolean(problem)}>
        <legend className="sr-only">Cara bayar</legend>
        {choices.map((choice) => (
          <label
            key={choice.value}
            className={cn(
              "flex cursor-pointer gap-4 rounded-2xl border p-5 has-focus-visible:ring-2 has-focus-visible:ring-neutral-400",
              option === choice.value
                ? "border-neutral-900 ring-1 ring-neutral-900"
                : "border-neutral-300",
            )}
          >
            <input
              type="radio"
              name="payment-option"
              value={choice.value}
              checked={option === choice.value}
              onChange={() => setOption(choice.value)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-neutral-900"
            />
            <span className="flex-1">
              <span className="flex justify-between gap-3 font-semibold">
                <span>{choice.title}</span>
                <span className="tabular-nums">{formatIdr(choice.amount)}</span>
              </span>
              <span className="mt-1.5 block text-sm text-neutral-600">
                {choice.text}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <FormError message={problem} />
      <div>
        <PayButton
          key={option}
          orderId={orderId}
          option={option}
          amount={option === "FULL" ? maxPrice : downPayment}
          disabled={Boolean(problem)}
        />
        <p className="mt-3 text-center text-xs text-neutral-600">
          {simulated
            ? "Mode demo: pembayaran disimulasikan, tidak ada uang sungguhan"
            : "QRIS, transfer bank, atau dompet digital. Terkonfirmasi otomatis."}
        </p>
      </div>
    </Panel>
  );
}

export function BalanceCard({
  orderId,
  balance,
  finalPrice,
  paid,
}: {
  orderId: string;
  balance: number;
  finalPrice: number;
  paid: number;
}) {
  return (
    <Panel className="space-y-6">
      <div>
        <h2 className="font-semibold">Sisa tagihan</h2>
        <p className="mt-1 text-4xl font-semibold tabular-nums sm:text-5xl">
          {formatIdr(balance)}
        </p>
        <p className="mt-2 text-sm text-neutral-600">
          Harga akhir {formatIdr(finalPrice)}, sudah dibayar {formatIdr(paid)}.
          Pesanan bisa diambil setelah lunas.
        </p>
      </div>
      <PayButton orderId={orderId} option="BALANCE" amount={balance} />
    </Panel>
  );
}
