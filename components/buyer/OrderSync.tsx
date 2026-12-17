"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const INTERVAL_MS = 6_000;

/** Menyegarkan halaman selama status pesanan masih bisa berubah sendiri. */
export function OrderSync({
  orderId,
  checkPayment,
}: {
  orderId: string;
  checkPayment: boolean;
}) {
  const router = useRouter();

  useEffect(() => {
    async function tick() {
      if (document.hidden) {
        return;
      }
      if (checkPayment) {
        await fetch(`/api/orders/${orderId}/payments/sync`, {
          method: "POST",
        }).catch(() => undefined);
      }
      router.refresh();
    }
    if (checkPayment) {
      void tick();
    }
    const timer = setInterval(() => void tick(), INTERVAL_MS);
    return () => clearInterval(timer);
  }, [orderId, checkPayment, router]);

  return null;
}
