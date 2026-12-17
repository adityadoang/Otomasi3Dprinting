import type { PaymentStatus } from "@prisma/client";
import { AppError, ERROR_CODES } from "@/lib/errors";

// Hanya sandbox: aplikasi ini tidak pernah memproses uang sungguhan.
// Alamatnya bisa dialihkan lewat env untuk pengujian.
const SNAP_URL =
  process.env.MIDTRANS_SNAP_URL || "https://app.sandbox.midtrans.com/snap/v1";
const API_URL =
  process.env.MIDTRANS_API_URL || "https://api.sandbox.midtrans.com/v2";
const TIMEOUT_MS = 15_000;

export function isMidtransConfigured(): boolean {
  return Boolean(process.env.MIDTRANS_SERVER_KEY?.trim());
}

async function call(url: string, init?: RequestInit) {
  const key = process.env.MIDTRANS_SERVER_KEY?.trim() ?? "";
  try {
    const res = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
      },
    });
    return {
      ok: res.ok,
      body: (await res.json()) as Record<string, unknown>,
    };
  } catch (err: unknown) {
    console.error("Midtrans tidak dapat dihubungi:", err);
    throw new AppError(
      ERROR_CODES.PAYMENT_UNAVAILABLE,
      "Layanan pembayaran sedang tidak bisa dihubungi. Coba lagi sebentar.",
      502
    );
  }
}

export async function createSnapTransaction(input: {
  providerOrderId: string;
  amountIdr: number;
  finishUrl: string;
  expiryMinutes: number;
}): Promise<string> {
  // Nama, email, dan nomor pembeli sengaja tidak ikut dikirim.
  const { ok, body } = await call(`${SNAP_URL}/transactions`, {
    method: "POST",
    body: JSON.stringify({
      transaction_details: {
        order_id: input.providerOrderId,
        gross_amount: input.amountIdr,
      },
      credit_card: { secure: true },
      callbacks: { finish: input.finishUrl },
      expiry: { unit: "minutes", duration: input.expiryMinutes },
    }),
  });
  if (!ok || typeof body.redirect_url !== "string") {
    console.error("Midtrans menolak transaksi:", body.error_messages ?? body);
    throw new AppError(
      ERROR_CODES.PAYMENT_UNAVAILABLE,
      "Tagihan gagal dibuat di layanan pembayaran.",
      502
    );
  }
  return body.redirect_url;
}

/** null berarti belum ada keputusan. */
export function mapTransactionStatus(
  transactionStatus: unknown,
  fraudStatus: unknown
): PaymentStatus | null {
  switch (String(transactionStatus).toLowerCase()) {
    case "settlement":
      return "PAID";
    case "capture":
      return fraudStatus === undefined ||
        String(fraudStatus).toLowerCase() === "accept"
        ? "PAID"
        : null;
    case "cancel":
    case "failure":
      return "FAILED";
    case "expire":
      return "EXPIRED";
    // "deny" tidak final: pembeli masih bisa mencoba cara bayar lain.
    default:
      return null;
  }
}

export async function fetchTransactionStatus(providerOrderId: string): Promise<{
  status: PaymentStatus | null;
  amountIdr: number | null;
  method: string | null;
}> {
  const { body } = await call(
    `${API_URL}/${encodeURIComponent(providerOrderId)}/status`
  );
  // Midtrans baru mengenal transaksi setelah pembeli memilih cara bayar.
  if (String(body.status_code) === "404") {
    return { status: null, amountIdr: null, method: null };
  }
  if (body.order_id !== providerOrderId) {
    console.error("Jawaban status Midtrans tidak dikenali:", body.status_code);
    throw new AppError(
      ERROR_CODES.PAYMENT_UNAVAILABLE,
      "Status pembayaran tidak bisa dibaca.",
      502
    );
  }
  return {
    status: mapTransactionStatus(body.transaction_status, body.fraud_status),
    amountIdr: Number(body.gross_amount),
    method: typeof body.payment_type === "string" ? body.payment_type : null,
  };
}
