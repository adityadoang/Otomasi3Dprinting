"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Panel, PanelTitle, Row } from "@/components/shared/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/post-json";
import { PAYMENT_LABEL } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import type { QuotationItem } from "./ApprovalGate";

export type SellerPayments = {
  paid_idr: number;
  payments: { id: string; kind: string; amount_idr: number }[];
  refund: {
    status: string;
    amount_idr: number;
    bank_name: string | null;
    account_no: string | null;
    holder_name: string | null;
  } | null;
};

export function ProductionPanel({
  orderId,
  orderStatus,
  quotation,
  scheduled,
  money,
  onActionComplete,
}: {
  orderId: string;
  orderStatus: string;
  quotation: QuotationItem;
  scheduled: boolean;
  money: SellerPayments;
  onActionComplete: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const { refund, paid_idr: paid } = money;
  const balance = Math.max(0, (quotation.final_price_idr ?? 0) - paid);

  async function act(body: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      await postJson(`/api/orders/${orderId}/production`, body);
      toast.success(done);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
      onActionComplete();
    }
  }

  function finish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void act(
      {
        action: "finish",
        filament_grams: Number(form.get("grams")),
        print_minutes: Number(form.get("minutes")),
      },
      "Cetakan selesai. Harga akhir sudah dihitung."
    );
  }

  return (
    <Panel>
      <PanelTitle>Pembayaran dan produksi</PanelTitle>
      <div className="space-y-4">
        <dl>
          <Row label="Harga maksimal">{formatIdr(quotation.max_price_idr)}</Row>
          {money.payments.map((p) => (
            <Row key={p.id} label={`${PAYMENT_LABEL[p.kind]} diterima`}>
              {formatIdr(p.amount_idr)}
            </Row>
          ))}
          {quotation.final_price_idr !== null && (
            <Row label="Harga akhir" strong>
              {formatIdr(quotation.final_price_idr)}
            </Row>
          )}
          {balance > 0 && quotation.final_price_idr !== null && (
            <Row label="Sisa yang belum dibayar">{formatIdr(balance)}</Row>
          )}
        </dl>

        {orderStatus === "AWAITING_PAYMENT" && (
          <p className="text-sm text-muted-foreground">
            Tagihan sudah dikirim. Mesin dan stok otomatis dipesan begitu
            pembayaran masuk.
          </p>
        )}
        {orderStatus === "CONFIRMED" && !scheduled && (
          <>
            <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
              Pembayaran sudah masuk, tetapi mesin atau stoknya belum bisa
              dipesan.
            </p>
            <Button
              disabled={busy}
              onClick={() => act({ action: "schedule" }, "Pesanan terjadwal.")}
            >
              Jadwalkan sekarang
            </Button>
          </>
        )}
        {orderStatus === "CONFIRMED" && scheduled && (
          <Button
            disabled={busy}
            onClick={() => act({ action: "start" }, "Cetakan dimulai.")}
          >
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Mulai cetak
          </Button>
        )}
        {orderStatus === "PRINTING" && (
          <form onSubmit={finish} className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Isi pemakaian sebenarnya. Harga akhir dihitung dari sini dan tidak
              akan melewati harga maksimal.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="grams">Filamen terpakai (g)</Label>
                <Input
                  id="grams"
                  name="grams"
                  type="number"
                  min={0.1}
                  step={0.1}
                  required
                  defaultValue={quotation.filament_grams_total}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="minutes">Lama cetak (menit)</Label>
                <Input
                  id="minutes"
                  name="minutes"
                  type="number"
                  min={1}
                  step={1}
                  required
                  defaultValue={quotation.print_minutes_total}
                />
              </div>
            </div>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Selesai cetak
            </Button>
          </form>
        )}
        {orderStatus === "READY" && (
          <Button
            disabled={busy || balance > 0}
            onClick={() =>
              act({ action: "hand_over" }, "Pesanan ditandai sudah diambil.")
            }
          >
            {balance > 0 ? "Menunggu sisa pembayaran" : "Tandai sudah diambil"}
          </Button>
        )}

        {refund && (
          <div className="space-y-2 rounded-xl bg-neutral-100 p-4 text-sm">
            <p className="font-medium">
              Kembalian pembeli {formatIdr(refund.amount_idr)}
            </p>
            {refund.status === "AWAITING_BUYER" ? (
              <p className="text-muted-foreground">
                Menunggu persetujuan dan nomor rekening dari pembeli
              </p>
            ) : (
              <p>
                {refund.bank_name} {refund.account_no}, atas nama{" "}
                {refund.holder_name}
              </p>
            )}
            {refund.status === "APPROVED" && (
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  act({ action: "refund_sent" }, "Kembalian ditandai terkirim.")
                }
              >
                Tandai sudah ditransfer
              </Button>
            )}
            {refund.status === "SENT" && (
              <p className="text-emerald-700">Sudah ditransfer</p>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
