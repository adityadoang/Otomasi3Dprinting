"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatIdr } from "@/lib/utils/money";
import { formatWibDateTime } from "@/lib/utils/time";

export type QuotationPreviewProps = {
  quotationCode: string;
  orderCode: string;
  customerName: string;
  materialCode: string;
  colorName: string;
  quantity: number;
  filamentGramsTotal: number;
  printMinutesTotal: number;
  roundedPriceIdr: number;
  printerName: string | null;
  proposedStart: string | null;
  proposedEnd: string | null;
};

export function QuotationPreview(props: QuotationPreviewProps) {
  const [copied, setCopied] = useState(false);

  const durationHours = (props.printMinutesTotal / 60).toFixed(1);

  const messageText = [
    `Penawaran Harga PrintFlow Studio (${props.quotationCode})`,
    `Pesanan: ${props.orderCode} - ${props.customerName}`,
    `Spesifikasi: ${props.materialCode} ${props.colorName}, ${props.quantity} pcs`,
    `Estimasi Material: ${props.filamentGramsTotal} g | Durasi Cetak: ${props.printMinutesTotal} menit (~${durationHours} jam)`,
    `Mesin & Jadwal: ${props.printerName ?? "Menunggu penjadwalan"} (${formatWibDateTime(props.proposedStart)} s.d. ${formatWibDateTime(props.proposedEnd)})`,
    `Total Harga: ${formatIdr(props.roundedPriceIdr)}`,
    ``,
    `Silakan konfirmasi jika penawaran ini disetujui untuk segera diproduksi.`,
  ].join("\n");

  async function handleCopy() {
    await navigator.clipboard.writeText(messageText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <Card className="border-emerald-200 bg-emerald-50/40">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-semibold text-emerald-950">
          Draf Teks Quotation Siap Kirim
        </CardTitle>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleCopy}
          className="gap-1.5 bg-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              <span>Tersalin</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Salin Teks</span>
            </>
          )}
        </Button>
      </CardHeader>
      <CardContent>
        <pre className="whitespace-pre-wrap rounded-md border bg-white p-3 font-sans text-xs leading-relaxed text-slate-800">
          {messageText}
        </pre>
      </CardContent>
    </Card>
  );
}
