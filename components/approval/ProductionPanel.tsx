"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Panel, PanelTitle, Row } from "@/components/shared/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/client/post-json";
import { SELLER_CANCELLABLE_STATUSES } from "@/lib/orders/statuses";
import { formatDuration, PAYMENT_LABEL } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import { BUYER_PROGRESS_BUFFER_MINUTES } from "@/lib/utils/progress";
import type { QuotationItem } from "./ApprovalGate";
import { RejectOrderDialog } from "./RejectOrderDialog";
import { WasteField } from "./WasteField";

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
  sellerEstimatedMinutes,
  money,
  setupFee,
  onActionComplete,
}: {
  orderId: string;
  orderStatus: string;
  quotation: QuotationItem;
  scheduled: boolean;
  sellerEstimatedMinutes: number | null;
  money: SellerPayments;
  setupFee: { normal: number; ceiling: number };
  onActionComplete: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [startMinutes, setStartMinutes] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(
    sellerEstimatedMinutes !== null ? String(sellerEstimatedMinutes) : ""
  );
  const { refund, paid_idr: paid } = money;
  const balance = Math.max(0, (quotation.final_price_idr ?? 0) - paid);
  const printerDown =
    scheduled &&
    quotation.printer !== null &&
    quotation.printer.status !== "ACTIVE";
  const printing = orderStatus === "PRINTING";
  const canMove = scheduled && (orderStatus === "CONFIRMED" || printing);
  const parsedDuration = Number(durationMinutes);
  const hasValidDuration =
    Number.isInteger(parsedDuration) && parsedDuration > 0;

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

  function startPrint(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = startMinutes.trim();
    if (trimmed) {
      const minutes = Number(trimmed);
      if (!Number.isInteger(minutes) || minutes <= 0) {
        toast.error("Perkiraan durasi cetak harus bilangan bulat positif.");
        return;
      }
      void act(
        { action: "start", estimated_minutes: minutes },
        "Cetakan dimulai dan durasi untuk pembeli sudah diatur."
      );
      return;
    }
    void act({ action: "start" }, "Cetakan dimulai.");
  }

  function saveDuration(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const minutes = Number(durationMinutes);
    if (!Number.isInteger(minutes) || minutes <= 0) {
      toast.error("Isi durasi cetak dalam menit (bilangan bulat positif).");
      return;
    }
    void act(
      { action: "set_duration", estimated_minutes: minutes },
      "Durasi cetak disimpan. Progress pembeli sudah aktif."
    );
  }

  function move(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const wasted = new FormData(event.currentTarget).get("wasted");
    void act(
      {
        action: "move",
        ...(printing ? { wasted_grams: Number(wasted) } : {}),
      },
      "Pesanan dipindah ke mesin lain yang paling cepat kosong."
    );
  }

  function finish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void act(
      {
        action: "finish",
        filament_grams: Number(form.get("grams")),
        print_minutes: Number(form.get("minutes")),
        setup_fee_idr: Number(form.get("setup")),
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
        {canMove && printerDown && (
          <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            {quotation.printer?.name} sedang tidak siap. Pindahkan pesanan ini
            ke mesin lain, atau batalkan dan kembalikan uangnya.
          </p>
        )}
        {orderStatus === "CONFIRMED" && scheduled && !printerDown && (
          <form onSubmit={startPrint} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="start-estimated-minutes">
                Perkiraan durasi cetak (menit, opsional)
              </Label>
              <Input
                id="start-estimated-minutes"
                type="number"
                min={1}
                max={100000}
                step={1}
                placeholder={`Mis. ${quotation.print_minutes_total}`}
                value={startMinutes}
                onChange={(e) => setStartMinutes(e.target.value)}
              />
              <p className="text-xs text-ink-soft">
                Progress bar di sisi pembeli baru tampil setelah durasi ini
                diisi (tampilan pembeli otomatis +{BUYER_PROGRESS_BUFFER_MINUTES}{" "}
                menit).
              </p>
            </div>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Mulai cetak
            </Button>
          </form>
        )}
        {orderStatus === "PRINTING" && (
          <div className="space-y-5">
            <form
              onSubmit={saveDuration}
              className="space-y-3 rounded-xl bg-neutral-100 p-3.5"
            >
              <p className="text-sm font-medium">
                Durasi cetak (untuk progress pembeli)
              </p>
              {sellerEstimatedMinutes === null && (
                <p className="rounded-md bg-amber-100 p-2.5 text-xs text-amber-900">
                  Progress pembeli belum muncul sebelum durasi cetak diisi.
                </p>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="estimated-minutes">
                  Durasi dari penjual (menit)
                </Label>
                <Input
                  id="estimated-minutes"
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  required
                  placeholder={`Mis. ${quotation.print_minutes_total}`}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  className="bg-white"
                />
                {hasValidDuration && (
                  <p className="text-xs text-neutral-600">
                    Tampilan pembeli (+1 jam):{" "}
                    <strong>
                      {formatDuration(
                        parsedDuration + BUYER_PROGRESS_BUFFER_MINUTES
                      )}
                    </strong>
                  </p>
                )}
              </div>
              <Button type="submit" size="sm" variant="outline" disabled={busy}>
                {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Simpan durasi
              </Button>
            </form>

            <form onSubmit={finish} className="space-y-3 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                Isi pemakaian sebenarnya. Harga akhir dihitung dari sini dan
                tidak akan melewati harga maksimal.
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
                    defaultValue={
                      sellerEstimatedMinutes ?? quotation.print_minutes_total
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="setup">Biaya persiapan (Rp)</Label>
                <Input
                  id="setup"
                  name="setup"
                  type="number"
                  min={0}
                  max={setupFee.ceiling}
                  step={1}
                  required
                  defaultValue={setupFee.normal}
                />
                <p className="text-xs text-ink-soft">
                  Paling tinggi {formatIdr(setupFee.ceiling)}
                </p>
              </div>
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                Selesai cetak
              </Button>
            </form>
          </div>
        )}
        {canMove && (
          <form onSubmit={move} className="space-y-3 border-t pt-4">
            {printing && (
              <>
                <p className="text-sm text-muted-foreground">
                  Cetakannya gagal? Pindahkan, lalu ulangi dari awal di mesin
                  lain.
                </p>
                <WasteField id="move-waste" />
              </>
            )}
            <Button
              type="submit"
              variant={printerDown ? "default" : "outline"}
              disabled={busy}
            >
              Pindahkan ke mesin lain
            </Button>
          </form>
        )}
        {SELLER_CANCELLABLE_STATUSES.includes(orderStatus) && (
          <RejectOrderDialog
            orderId={orderId}
            label="Batalkan pesanan"
            description={
              paid > 0
                ? `Mesin dan stoknya dilepas, dan ${formatIdr(paid)} dikembalikan ke pembeli setelah rekeningnya diisi. Pembatalan tidak bisa diurungkan.`
                : "Tagihannya langsung ditutup dan tidak bisa dibuka lagi. Pembeli membaca alasan di bawah ini."
            }
            done="Pesanan dibatalkan. Pembeli bisa membaca alasannya."
            askWaste={printing}
            onRejected={onActionComplete}
          />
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
                  act(
                    { action: "refund_sent", amount_idr: refund.amount_idr },
                    "Kembalian ditandai terkirim."
                  )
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
