"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Box,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Code2,
  Download,
  History,
  Loader2,
  Play,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { AgentTracePanel } from "@/components/agent-trace/AgentTracePanel";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
import { TraceStepCard, type TraceStep } from "@/components/agent-trace/TraceStepCard";
import {
  ApprovalGate,
  type QuotationItem,
} from "@/components/approval/ApprovalGate";
import type { PrinterOption } from "@/components/approval/QuotationEditor";
import { QuotationPreview } from "@/components/approval/QuotationPreview";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getActiveLlmOverride } from "@/lib/client/llm-storage";
import { cn } from "@/lib/utils";
import { formatWibDateTime } from "@/lib/utils/time";
import { Model3DViewer, type ViewerModelFormat } from "./Model3DViewer";

type GeometryMetadataView = {
  format?: string;
  triangle_count?: number;
  volume_cm3?: number;
  bounding_box_mm?: { x: number; y: number; z: number };
  is_watertight?: boolean;
  warnings?: string[];
  source?: string;
  engine_label?: string;
  sculta_pipe?: string;
  glb_url?: string | null;
  preview_image_url?: string | null;
  reference_image_url?: string | null;
  reference_prompt?: string | null;
};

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
};

const POST_PROCESSING_TEXT: Record<string, string> = {
  NONE: "Tanpa Post-Processing",
  BASIC_SANDING: "Amplas Dasar",
  PAINTING: "Cat / Finishing",
  ASSEMBLY: "Perakitan",
};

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
  const [showHistory, setShowHistory] = useState(false);
  const [showScultaCode, setShowScultaCode] = useState(false);
  const [modelViewMode, setModelViewMode] = useState<"3d" | "png">("3d");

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
          data.error?.message ?? "Gagal memulai eksekusi agen."
        );
      }

      setActiveRunId(data.run_id);
      toast.success("Agen dimulai. Memantau jejak eksekusi secara real-time...");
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
    (order.status === "PROCESSING" && activeRun?.status === "FAILED");

  const geometry = (order.model_file?.geometry_metadata ??
    null) as GeometryMetadataView | null;

  const viewerTarget: { url: string; format: ViewerModelFormat } | null =
    geometry?.glb_url
      ? { url: geometry.glb_url, format: "glb" }
      : order.model_file?.storage_path
        ? {
            url: order.model_file.storage_path,
            format:
              order.model_file.file_format === "obj" ||
              order.model_file.original_name.toLowerCase().endsWith(".obj")
                ? "obj"
                : "stl",
          }
        : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-md border bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali</span>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-xl font-bold text-slate-900">
                {order.order_code}
              </h1>
              <StatusBadge status={order.status} />
            </div>
            <p className="text-xs text-muted-foreground">
              {order.customer.name} ({order.customer.contact})
            </p>
          </div>
        </div>

        {canStartAgent && (
          <Button
            type="button"
            onClick={handleStartAgent}
            disabled={isStartingAgent}
            className="gap-2"
          >
            {isStartingAgent ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            <span>
              {isStartingAgent ? "Memulai Agen..." : "Jalankan Agen"}
            </span>
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1 space-y-4">
          <Card className="bg-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Ringkasan Pesanan</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs text-muted-foreground">
                  Material &amp; Warna
                </div>
                <div className="font-medium">
                  {order.material_code} — {order.color_name}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Jumlah</div>
                <div className="font-medium">{order.quantity} pcs</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">
                  Post-Processing
                </div>
                <div className="font-medium">
                  {POST_PROCESSING_TEXT[order.post_processing] ??
                    order.post_processing}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">
                  Deadline (WIB)
                </div>
                <div className="font-medium">
                  {formatWibDateTime(order.deadline)}
                </div>
              </div>
              {order.notes && (
                <div className="sm:col-span-2">
                  <div className="text-xs text-muted-foreground">Catatan</div>
                  <div className="mt-0.5 rounded-md bg-slate-50 p-2.5 text-slate-700">
                    {order.notes}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="bg-white">
            <CardHeader className="flex flex-row items-center gap-2 space-y-0 pb-3">
              <Box className="h-4 w-4 text-sky-600" />
              <CardTitle className="text-base">
                Informasi Model 3D
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!order.model_file ? (
                <p className="text-sm text-muted-foreground">
                  Tidak ada file model 3D terlampir (menggunakan spesifikasi manual).
                </p>
              ) : (
                <div className="space-y-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-800">
                        {order.model_file.original_name}
                      </span>
                      {(geometry?.source === "sculta_ai" ||
                        geometry?.source === "hunyuan3d_hf" ||
                        geometry?.source === "triposg_hf") && (
                        <Badge className="gap-1 bg-sky-600 text-[10px] text-white">
                          <Sparkles className="h-3 w-3" />
                          <span>
                            {geometry.engine_label ??
                              (geometry.source === "sculta_ai"
                                ? "Dibuat AI + Sculta"
                                : "Dibuat AI (Hunyuan3D)")}
                          </span>
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {order.model_file.file_format.toUpperCase()} •{" "}
                        {(order.model_file.size_bytes / 1024).toFixed(1)} KB
                      </span>
                      {order.model_file.storage_path && (
                        <a
                          href={order.model_file.storage_path}
                          download={order.model_file.original_name}
                          className={cn(
                            buttonVariants({ variant: "outline", size: "xs" }),
                            "gap-1"
                          )}
                        >
                          <Download className="h-3 w-3" />
                          <span>Unduh .STL</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {(viewerTarget || geometry?.preview_image_url || geometry?.reference_image_url) && (
                    <div className="space-y-3">
                      {viewerTarget && geometry?.preview_image_url && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            size="xs"
                            variant={modelViewMode === "3d" ? "default" : "outline"}
                            onClick={() => setModelViewMode("3d")}
                          >
                            3D Interaktif (Putar 360°)
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant={modelViewMode === "png" ? "default" : "outline"}
                            onClick={() => setModelViewMode("png")}
                          >
                            Pratinjau 4-Sudut (PNG)
                          </Button>
                        </div>
                      )}

                      <div
                        className={cn(
                          "grid gap-3",
                          geometry?.reference_image_url
                            ? "sm:grid-cols-2"
                            : "grid-cols-1"
                        )}
                      >
                        {viewerTarget && (modelViewMode === "3d" || !geometry?.preview_image_url) ? (
                          <Model3DViewer
                            url={viewerTarget.url}
                            format={viewerTarget.format}
                            heightClassName="h-64"
                          />
                        ) : geometry?.preview_image_url ? (
                          <div className="overflow-hidden rounded-lg border bg-slate-100">
                            <div className="border-b bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
                              Pratinjau 3D Studio (Sculta)
                            </div>
                            <img
                              src={geometry.preview_image_url}
                              alt="Pratinjau 3D Sculta"
                              className="h-auto w-full object-contain"
                            />
                          </div>
                        ) : null}

                        {geometry?.reference_image_url && (
                          <div className="overflow-hidden rounded-lg border bg-slate-100">
                            <div className="border-b bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
                              Gambar Referensi Pelanggan
                            </div>
                            <img
                              src={geometry.reference_image_url}
                              alt="Gambar referensi"
                              className="h-56 w-full bg-white object-contain"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {geometry ? (
                    <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-4">
                      <div>
                        <div className="text-xs text-muted-foreground">
                          Segitiga
                        </div>
                        <div className="font-mono font-semibold">
                          {geometry.triangle_count?.toLocaleString("id-ID") ?? "-"}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">
                          Volume
                        </div>
                        <div className="font-mono font-semibold">
                          {geometry.volume_cm3 ?? "-"} cm³
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">
                          Bounding Box (mm)
                        </div>
                        <div className="font-mono text-xs font-semibold">
                          {geometry.bounding_box_mm
                            ? `${geometry.bounding_box_mm.x} × ${geometry.bounding_box_mm.y} × ${geometry.bounding_box_mm.z}`
                            : "-"}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-muted-foreground">
                          Watertight
                        </div>
                        <div
                          className={`font-semibold ${
                            geometry.is_watertight
                              ? "text-emerald-700"
                              : "text-amber-700"
                          }`}
                        >
                          {geometry.is_watertight ? "Ya (Valid)" : "Tidak"}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Metadata geometri akan dihitung oleh agen saat dijalankan.
                    </p>
                  )}

                  {geometry && geometry.is_watertight === false && (
                    <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Mesh model ini tidak watertight. Agen akan menandai estimasi dengan tingkat kepercayaan <strong>medium</strong>.
                      </span>
                    </div>
                  )}

                  {geometry?.sculta_pipe && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowScultaCode((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:underline"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        <span>
                          {showScultaCode
                            ? "Sembunyikan Kode Sculta-Pipe"
                            : "Lihat Kode Sculta-Pipe"}
                        </span>
                      </button>
                      {showScultaCode && (
                        <pre className="mt-2 max-h-56 overflow-auto rounded-md border bg-slate-950 p-3 font-mono text-xs text-slate-100">
                          {geometry.sculta_pipe}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {latestQuotation?.schedule && (
            <Card className="border-emerald-200 bg-white">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-emerald-600" />
                  <CardTitle className="text-base">
                    Jadwal Mesin Terkunci
                  </CardTitle>
                </div>
                <StatusBadge status={latestQuotation.schedule.status} />
              </CardHeader>
              <CardContent className="grid gap-2 text-sm sm:grid-cols-3">
                <div>
                  <div className="text-xs text-muted-foreground">Mesin</div>
                  <div className="font-medium">
                    {latestQuotation.printer?.name ?? "-"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Mulai (WIB)</div>
                  <div className="text-xs font-medium">
                    {formatWibDateTime(latestQuotation.schedule.starts_at)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Selesai (WIB)</div>
                  <div className="text-xs font-medium">
                    {formatWibDateTime(latestQuotation.schedule.ends_at)}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {latestQuotation &&
            (latestQuotation.status === "SENT_READY" ||
              latestQuotation.status === "APPROVED") && (
              <QuotationPreview
                quotationCode={latestQuotation.quotation_code}
                orderCode={order.order_code}
                customerName={order.customer.name}
                materialCode={latestQuotation.material_code}
                colorName={latestQuotation.color_name}
                quantity={latestQuotation.quantity}
                filamentGramsTotal={latestQuotation.filament_grams_total}
                printMinutesTotal={latestQuotation.print_minutes_total}
                roundedPriceIdr={latestQuotation.rounded_price_idr}
                printerName={latestQuotation.printer?.name ?? null}
                proposedStart={latestQuotation.proposed_start}
                proposedEnd={latestQuotation.proposed_end}
              />
            )}

          {activeRun?.status === "FAILED" && activeRun.failure_reason && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <strong>Eksekusi Agen Gagal:</strong> {activeRun.failure_reason}
            </div>
          )}

          {previousRuns.length > 0 && (
            <Card className="bg-white">
              <CardHeader className="pb-2">
                <button
                  type="button"
                  onClick={() => setShowHistory((prev) => !prev)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <History className="h-4 w-4 text-slate-500" />
                    <span>Riwayat Run Sebelumnya ({previousRuns.length})</span>
                  </span>
                  {showHistory ? (
                    <ChevronUp className="h-4 w-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                  )}
                </button>
              </CardHeader>
              {showHistory && (
                <CardContent className="space-y-4 pt-2">
                  {previousRuns.map((run) => (
                    <div
                      key={run.run_id}
                      className="space-y-2 rounded-lg border bg-slate-50 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-slate-600">
                          {run.model_name} • {formatWibDateTime(run.started_at)}
                        </span>
                        <StatusBadge status={run.status} />
                      </div>
                      <div className="space-y-2">
                        {run.logs.map((step) => (
                          <TraceStepCard
                            key={`${step.run_id}-${step.step_index}`}
                            step={step}
                            runStatus={run.status}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </CardContent>
              )}
            </Card>
          )}
        </div>

        <div className="w-full space-y-4 lg:w-[420px] lg:shrink-0">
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
            <Card className="bg-white">
              <CardContent className="flex flex-col items-center justify-center p-8 text-center">
                <Bot className="h-10 w-10 text-slate-300" />
                <h3 className="mt-3 text-sm font-semibold text-slate-800">
                  Jejak Eksekusi Agen Belum Tersedia
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Klik tombol <strong>Jalankan Agen</strong> untuk memproses file 3D, mengecek stok filamen, mencari slot mesin, dan menyusun quotation.
                </p>
              </CardContent>
            </Card>
          )}

          {latestQuotation && (
            <ApprovalGate
              quotation={latestQuotation}
              activePrinters={order.active_printers}
              onActionComplete={() => {
                void refreshOrder();
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
