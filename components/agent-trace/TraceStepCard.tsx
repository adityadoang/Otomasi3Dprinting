"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ToolCallBlock } from "./ToolCallBlock";

export type TraceStep = {
  run_id: string;
  step_index: number;
  step_type: "THOUGHT" | "TOOL_CALL" | "TOOL_RESULT" | "ERROR" | "CHECKPOINT";
  content: string;
  tool_name: string | null;
  tool_input: unknown;
  tool_output: unknown;
  duration_ms: number | null;
  created_at?: string;
};

const STEP_LABELS: Record<TraceStep["step_type"], string> = {
  THOUGHT: "Pemikiran Agen",
  TOOL_CALL: "Pemanggilan Tool",
  TOOL_RESULT: "Hasil Tool",
  CHECKPOINT: "Checkpoint HITL",
  ERROR: "Kesalahan",
};

export function TraceStepCard({
  step,
  runStatus,
}: {
  step: TraceStep;
  runStatus?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const hasError =
    step.step_type === "ERROR" ||
    (step.tool_output !== null &&
      typeof step.tool_output === "object" &&
      "error" in (step.tool_output as Record<string, unknown>));

  const renderIcon = () => {
    switch (step.step_type) {
      case "THOUGHT":
        return <Lightbulb className="h-4 w-4 text-amber-500" />;
      case "TOOL_CALL":
        return <Wrench className="h-4 w-4 text-sky-600" />;
      case "TOOL_RESULT":
        return hasError ? (
          <AlertCircle className="h-4 w-4 text-red-600" />
        ) : (
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        );
      case "CHECKPOINT":
        return <ShieldCheck className="h-4 w-4 text-violet-600" />;
      case "ERROR":
        return <XCircle className="h-4 w-4 text-red-600" />;
    }
  };

  const isLongThought =
    step.step_type === "THOUGHT" && step.content.length > 160;
  const displayedContent =
    isLongThought && !expanded
      ? `${step.content.slice(0, 160)}...`
      : step.content;

  return (
    <article
      className={`rounded-lg border p-3 shadow-xs transition-colors ${
        step.step_type === "CHECKPOINT"
          ? "border-violet-200 bg-violet-50/60"
          : hasError
            ? "border-red-200 bg-red-50/50"
            : "bg-white"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {renderIcon()}
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            {STEP_LABELS[step.step_type]}
          </span>
          {step.step_type === "CHECKPOINT" &&
            runStatus === "AWAITING_APPROVAL" && (
              <Badge className="bg-violet-600 text-[10px] text-white">
                Menunggu Persetujuan
              </Badge>
            )}
        </div>
        {step.duration_ms !== null && (
          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
            {step.duration_ms} ms
          </span>
        )}
      </div>

      <p
        className={`mt-2 text-sm leading-relaxed ${
          step.step_type === "THOUGHT"
            ? "text-slate-600"
            : hasError
              ? "text-red-700"
              : "text-slate-800"
        }`}
      >
        {displayedContent}
      </p>

      {isLongThought && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3 w-3" />
              <span>Ringkas</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" />
              <span>Lihat selengkapnya</span>
            </>
          )}
        </button>
      )}

      {step.tool_name && (
        <code className="mt-2 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium text-slate-700">
          {step.tool_name}
        </code>
      )}

      {step.tool_input !== null && step.tool_input !== undefined && (
        <ToolCallBlock label="Input" data={step.tool_input} />
      )}

      {step.tool_output !== null && step.tool_output !== undefined && (
        <ToolCallBlock
          label="Output"
          data={step.tool_output}
          tone={hasError ? "error" : "success"}
        />
      )}
    </article>
  );
}
