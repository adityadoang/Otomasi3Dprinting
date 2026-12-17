"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Panel, PanelTitle, pillOutline } from "@/components/shared/ui";
import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatGrams,
  MATERIAL_LABEL,
} from "@/lib/utils/labels";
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
  maxPriceIdr: number;
  printerName: string | null;
  proposedStart: string | null;
  proposedEnd: string | null;
};

export function QuotationPreview(props: QuotationPreviewProps) {
  const [copied, setCopied] = useState(false);

  const messageText = [
    `Penawaran PrintFlow ${props.quotationCode}`,
    `Pesanan: ${props.orderCode}, ${props.customerName}`,
    `Cetakan: ${MATERIAL_LABEL[props.materialCode]} ${props.colorName}, ${props.quantity} buah`,
    `Paling banyak ${formatGrams(props.filamentGramsTotal)} filamen dan ${formatDuration(props.printMinutesTotal)} cetak`,
    props.printerName && props.proposedStart
      ? `Jadwal: ${props.printerName}, ${formatWibDateTime(props.proposedStart)} sampai ${formatWibDateTime(props.proposedEnd)}`
      : "Jadwal: menunggu mesin kosong",
    `Harga maksimal: ${formatIdr(props.maxPriceIdr)}. Harga akhir bisa lebih murah, tidak bisa lebih mahal.`,
    ``,
    `Pesanan masuk antrean cetak setelah DP 50% atau pembayaran penuh diterima.`,
  ].join("\n");

  async function handleCopy() {
    await navigator.clipboard.writeText(messageText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const Icon = copied ? Check : Copy;
  return (
    <Panel className="max-xl:order-1">
      <PanelTitle
        aside={
          <button
            type="button"
            onClick={handleCopy}
            className={cn(pillOutline, "min-h-9 px-4")}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {copied ? "Tersalin" : "Salin teks"}
          </button>
        }
      >
        Teks tagihan untuk pembeli
      </PanelTitle>
      <p className="rounded-xl bg-neutral-100 p-4 text-sm whitespace-pre-wrap">
        {messageText}
      </p>
    </Panel>
  );
}
