"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { AgentTracePanel } from "@/components/agent-trace/AgentTracePanel";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
import {
  TraceTimeline,
  type TraceStep,
} from "@/components/agent-trace/TraceTimeline";
import {
  ApprovalGate,
  type QuotationItem,
} from "@/components/approval/ApprovalGate";
import { FeasibilityPanel } from "@/components/approval/FeasibilityPanel";
import { PriceBreakdown } from "@/components/approval/PriceBreakdown";
import {
  ProductionPanel,
  type SellerPayments,
} from "@/components/approval/ProductionPanel";
import type { PrinterOption } from "@/components/approval/QuotationEditor";
import { QuotationPreview } from "@/components/approval/QuotationPreview";
import {
  PageHeader,
  Panel,
  PanelTitle,
  pillPrimary,
  Row,
} from "@/components/shared/ui";
import { getActiveLlmOverride } from "@/lib/client/llm-storage";
import type { QuoteExplanation } from "@/lib/quotations/compute-quote";
import { cn } from "@/lib/utils";
import type { Feasibility } from "@/lib/orders/feasibility";
import type { SlotConflict } from "@/lib/scheduling/slot-conflict";
import { formatGrams, MATERIAL_LABEL } from "@/lib/utils/labels";
import { formatWibDateTime } from "@/lib/utils/time";
import { ModelPanel } from "./ModelPanel";

export type OrderDetailData = {
  id: string;
  order_code: string;
  material_code: string;
  color_name: string;
  quantity: number;
  post_processing: string;
  deadline: string;
  notes: string | null;
  status: string;
  created_at: string;
  customer: {
    id: string;
    name: string;
    contact: string;
    is_synthetic: boolean;
  };
  model_file: {
    id: string;
    original_name: string;
    storage_path?: string;
    file_format: string;
    size_bytes: number;
    geometry_metadata: unknown;
  } | null;
  quotations: (QuotationItem & {
    created_at: string;
    schedule: {
      id: string;
      printer_id: string;
      starts_at: string;
      ends_at: string;
      status: string;
      seller_estimated_minutes: number | null;
    } | null;
  })[];
  agent_runs: {
    run_id: string;
    order_id: string;
    status: string;
    failure_reason: string | null;
    model_name: string;
    total_tokens: number | null;
    started_at: string;
    finished_at: string | null;
    logs: TraceStep[];
  }[];
  active_printers: PrinterOption[];
  can_restart_agent: boolean;
  feasibility: (Feasibility & { measured: boolean }) | null;
  slot_conflict: SlotConflict | null;
  material_advice: {
    material_code: string;
    reason: string;
    available: boolean;
  } | null;
  color_request: string | null;
  reject_reason: string | null;
  price_breakdown: QuoteExplanation | null;
  setup_fee: { normal: number; ceiling: number };
  filament: {
    brand: string;
    color_hex: string;
    available_grams: number;
  } | null;
} & SellerPayments;

function SchedulePanel({ quotation }: { quotation: QuotationItem & {
  schedule: { starts_at: string; ends_at: string; status: string } | null;
} }) {
  const { schedule } = quotation;
  const startsAt = schedule?.starts_at ?? quotation.proposed_start;
  const endsAt = schedule?.ends_at ?? quotation.proposed_end;
  return (
    <Panel>
      <PanelTitle aside={quotation.printer?.name}>Jadwal cetak</PanelTitle>
      {startsAt ? (
        <dl>
          <Row label="Mulai">{formatWibDateTime(startsAt)}</Row>
          <Row label="Selesai paling lambat">{formatWibDateTime(endsAt)}</Row>
        </dl>
      ) : (
        <p className="text-sm text-neutral-600">
          Agen belum menemukan mesin yang kosong.
        </p>
      )}
      <p className="mt-3 text-xs text-ink-soft">
        {schedule
          ? "Mesin sudah dipesan untuk pesanan ini."
          : "Mesin belum dipesan. Jadwal dihitung ulang setelah pembayaran masuk."}
      </p>
    </Panel>
  );
}

function MaterialAdvicePanel({
  ordered,
  advice,
}: {
  ordered: string;
  advice: NonNullable<OrderDetailData["material_advice"]>;
}) {
  const matches = advice.material_code === ordered;
  const label = MATERIAL_LABEL[advice.material_code];
  return (
    <Panel>
      <PanelTitle aside={matches ? "Sudah cocok" : `Disarankan ${label}`}>
        Saran bahan dari agen
      </PanelTitle>
      <p className="text-sm text-neutral-600">{advice.reason}</p>
      {!matches && (
        <p className="mt-3 text-sm">
          Pembeli memilih {MATERIAL_LABEL[ordered]}.{" "}
          {advice.available
            ? `${label} tersedia. Hubungi pembeli bila bahannya perlu diganti.`
            : `${label} sedang tidak tersedia di toko.`}
        </p>
      )}
    </Panel>
  );
}

function StockPanel({
  needed,
  filament,
}: {
  needed: number;
  filament: NonNullable<OrderDetailData["filament"]>;
}) {
  const left = filament.available_grams - needed;
  const share = Math.min(100, (needed / filament.available_grams) * 100);
  return (
    <Panel>
      <PanelTitle
        aside={
          <span
            className={cn(
              "inline-flex h-6 items-center rounded-lg px-2 font-medium",
              left >= 0
                ? "bg-green-100 text-green-800"
                : "bg-red-100 text-red-700"
            )}
          >
            {left >= 0 ? "Stok cukup" : "Stok kurang"}
          </span>
        }
      >
        Stok filamen
      </PanelTitle>
      <div className="flex h-3 gap-1" aria-hidden>
        <span
          className="min-w-1 rounded border border-black/15"
          style={{ width: `${share}%`, backgroundColor: filament.color_hex }}
        />
        <span className="flex-1 rounded bg-neutral-200" />
      </div>
      <div className="mt-2 flex justify-between gap-3 text-xs text-neutral-600">
        <span>Dipakai paling banyak {formatGrams(needed)}</span>
        <span>
          {left >= 0
            ? `Sisa ${formatGrams(left)}`
            : `Kurang ${formatGrams(-left)}`}
        </span>
      </div>
    </Panel>
  );
}

export function OrderDetailWorkspace({
  initialOrder,
  initialRunId,
}: {
  initialOrder: OrderDetailData;
  initialRunId?: string;
}) {
  const [order, setOrder] = useState<OrderDetailData>(initialOrder);
  const [activeRunId, setActiveRunId] = useState<string | null>(
    initialRunId ?? initialOrder.agent_runs[0]?.run_id ?? null
  );
  const [isStartingAgent, setIsStartingAgent] = useState(false);

  const refreshOrder = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${order.id}`, { cache: "no-store" });
      if (!res.ok) return;
      const fresh = (await res.json()) as OrderDetailData;
      setOrder(fresh);
      if (fresh.agent_runs[0] && !activeRunId) {
        setActiveRunId(fresh.agent_runs[0].run_id);
      }
    } catch {
      // Ignore transient refresh failure
    }
  }, [order.id, activeRunId]);

  async function handleStartAgent() {
    setIsStartingAgent(true);
    try {
      const llmConfig = getActiveLlmOverride();
      const res = await fetch(`/api/orders/${order.id}/agent-runs`, {
        method: "POST",
        ...(llmConfig
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ llm_config: llmConfig }),
            }
          : {}),
      });
      const data = (await res.json()) as {
        run_id?: string;
        error?: { message?: string };
      };

      if (!res.ok || !data.run_id) {
        throw new Error(
          data.error?.message ?? "Gagal menjalankan agen."
        );
      }

      setActiveRunId(data.run_id);
      toast.success("Agen mulai bekerja.");
      await refreshOrder();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menjalankan agen."
      );
    } finally {
      setIsStartingAgent(false);
    }
  }

  const activeRun =
    order.agent_runs.find((r) => r.run_id === activeRunId) ??
    order.agent_runs[0] ??
    null;

  const previousRuns = activeRun
    ? order.agent_runs.filter((r) => r.run_id !== activeRun.run_id)
    : [];

  const latestQuotation = order.quotations[0] ?? null;
  const canStartAgent =
    order.status === "DRAFT" ||
    order.status === "NEEDS_REVISION" ||
    order.can_restart_agent;

  const awaitingSchedule =
    order.status !== "CANCELLED" &&
    latestQuotation &&
    !latestQuotation.schedule &&
    ["PENDING_APPROVAL", "SENT_READY"].includes(latestQuotation.status);

  return (
    <div className="space-y-6">
      <PageHeader
        crumb={
          <>
            <Link href="/orders" className="hover:underline">
              Pesanan
            </Link>{" "}
            / {order.order_code}
          </>
        }
        title={order.model_file?.original_name ?? "Model dari deskripsi"}
        description={`${order.customer.name} (${order.customer.contact}), dibutuhkan ${formatWibDateTime(order.deadline)}`}
      >
        <StatusBadge status={order.status} />
        {canStartAgent && (
          <button
            type="button"
            onClick={handleStartAgent}
            disabled={isStartingAgent}
            className={pillPrimary}
          >
            {isStartingAgent ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Play className="h-4 w-4" aria-hidden />
            )}
            {isStartingAgent ? "Memulai agen" : "Jalankan agen"}
          </button>
        )}
      </PageHeader>

      {/* Di layar sempit kedua kolom dilebur; teks tagihan dan riwayat agen turun ke akhir. */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 max-xl:contents xl:space-y-4">
          <ModelPanel order={order} />
          {latestQuotation && (
            <PriceBreakdown
              quotation={latestQuotation}
              breakdown={order.price_breakdown}
              onUpdated={() => {
                void refreshOrder();
              }}
            />
          )}
          {latestQuotation?.status === "SENT_READY" &&
            order.status !== "CANCELLED" && (
            <QuotationPreview
              quotationCode={latestQuotation.quotation_code}
              orderCode={order.order_code}
              customerName={order.customer.name}
              materialCode={latestQuotation.material_code}
              colorName={latestQuotation.color_name}
              quantity={latestQuotation.quantity}
              filamentGramsTotal={latestQuotation.max_filament_grams}
              printMinutesTotal={latestQuotation.max_print_minutes}
              maxPriceIdr={latestQuotation.max_price_idr}
              printerName={latestQuotation.printer?.name ?? null}
              proposedStart={latestQuotation.proposed_start}
              proposedEnd={latestQuotation.proposed_end}
            />
          )}
          {previousRuns.length > 0 && (
            <Panel className="max-xl:order-1">
              <details>
                <summary className="cursor-pointer font-semibold">
                  Percobaan agen sebelumnya ({previousRuns.length})
                </summary>
                <div className="mt-4 space-y-6">
                  {previousRuns.map((run) => (
                    <section key={run.run_id} className="border-t pt-4">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
                        <span>
                          {formatWibDateTime(run.started_at)}, {run.model_name}
                        </span>
                        <StatusBadge status={run.status} />
                      </div>
                      <TraceTimeline steps={run.logs} running={false} />
                    </section>
                  ))}
                </div>
              </details>
            </Panel>
          )}
        </div>

        <div className="min-w-0 max-xl:contents xl:space-y-4">
          {order.status === "CANCELLED" && (
            <Panel>
              <PanelTitle>Pesanan dibatalkan</PanelTitle>
              <p className="text-sm whitespace-pre-wrap text-neutral-700">
                {order.reject_reason ?? "Dibatalkan sendiri oleh pembeli."}
              </p>
            </Panel>
          )}
          {order.feasibility && (
            <FeasibilityPanel
              orderId={order.id}
              feasibility={order.feasibility}
              onRejected={() => {
                void refreshOrder();
              }}
            />
          )}
          {order.material_advice && (
            <MaterialAdvicePanel
              ordered={order.material_code}
              advice={order.material_advice}
            />
          )}
          {latestQuotation?.status === "SENT_READY" && (
            <ProductionPanel
              key={order.status}
              orderId={order.id}
              orderStatus={order.status}
              quotation={latestQuotation}
              scheduled={Boolean(latestQuotation.schedule)}
              sellerEstimatedMinutes={
                latestQuotation.schedule?.seller_estimated_minutes ?? null
              }
              money={order}
              setupFee={order.setup_fee}
              onActionComplete={() => {
                void refreshOrder();
              }}
            />
          )}
          {activeRun ? (
            <AgentTracePanel
              runId={activeRun.run_id}
              initialStatus={activeRun.status}
              initialSteps={activeRun.logs}
              onStatusChange={() => {
                void refreshOrder();
              }}
            />
          ) : (
            <Panel>
              <PanelTitle>Jejak agen</PanelTitle>
              <p className="text-sm text-neutral-600">
                Agen belum dijalankan. Tekan Jalankan agen untuk membaca file
                3D, memeriksa stok, mencari mesin, dan menghitung harganya.
              </p>
            </Panel>
          )}
          {activeRun?.status === "FAILED" && activeRun.failure_reason && (
            <p
              role="alert"
              className="rounded-[20px] bg-red-100 p-5 text-sm text-red-700"
            >
              Agen berhenti: {activeRun.failure_reason}
            </p>
          )}
          {latestQuotation && order.status !== "CANCELLED" && (
            <ApprovalGate
              quotation={latestQuotation}
              activePrinters={order.active_printers}
              slotConflict={order.slot_conflict}
              onActionComplete={() => {
                void refreshOrder();
              }}
            />
          )}
          {latestQuotation &&
            latestQuotation.status !== "REJECTED" &&
            order.status !== "CANCELLED" && (
            <SchedulePanel quotation={latestQuotation} />
          )}
          {awaitingSchedule && order.filament && (
            <StockPanel
              needed={latestQuotation.max_filament_grams}
              filament={order.filament}
            />
          )}
        </div>
      </div>
    </div>
  );
}
