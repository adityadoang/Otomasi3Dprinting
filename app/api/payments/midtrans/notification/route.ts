import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/api/body";
import { db } from "@/lib/db";
import { toErrorResponse } from "@/lib/errors";
import { isMidtransConfigured } from "@/lib/payments/midtrans";
import { syncPayment } from "@/lib/payments/service";

export const runtime = "nodejs";

const notificationSchema = z.object({ order_id: z.string().max(50) });

/**
 * Terbuka untuk Midtrans. Isi notifikasi tidak dipercaya: hanya order_id yang
 * dibaca, lalu statusnya ditanyakan langsung ke Midtrans.
 */
export async function POST(request: NextRequest) {
  try {
    const parsed = notificationSchema.safeParse(
      await readJson(request).catch(() => null)
    );
    if (parsed.success && isMidtransConfigured()) {
      const payment = await db.payment.findFirst({
        where: {
          provider_order_id: parsed.data.order_id,
          provider: "midtrans",
        },
      });
      if (payment) {
        await syncPayment(payment);
      }
    }
    return NextResponse.json({ status: "ok" });
  } catch (err: unknown) {
    // Status galat membuat Midtrans mengirim ulang notifikasinya.
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
