"use client";

import { useState } from "react";
import {
  Check,
  Lightbulb,
  Loader2,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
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

const TOOL_TITLE: Record<string, string> = {
  generate_3d_model_with_sculta: "Membuat model 3D",
  parse_3d_model_metadata: "Membaca file model",
  calculate_print_estimate: "Menghitung berat dan waktu",
  check_filament_inventory: "Memeriksa stok filamen",
  find_available_printer_slot: "Mencari jadwal mesin",
  calculate_printing_cost: "Menghitung biaya",
  create_pending_quotation: "Menyusun penawaran",
};

const LONG_TEXT = 160;

type Entry = { first: TraceStep; result: TraceStep | null };

/** Panggilan tool dan hasilnya dicatat terpisah; di layar jadi satu langkah. */
export function groupSteps(steps: TraceStep[]): Entry[] {
  const entries: Entry[] = [];
  for (const step of steps) {
    const call =
      step.step_type === "TOOL_RESULT"
        ? entries.find(
            (entry) =>
              entry.first.step_type === "TOOL_CALL" &&
              entry.first.tool_name === step.tool_name &&
              !entry.result
          )
        : undefined;
    if (call) {
      call.result = step;
    } else {
      entries.push({ first: step, result: null });
    }
  }
  return entries;
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toLocaleString("id-ID", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} dtk`;
}

function hasError(output: unknown): boolean {
  return typeof output === "object" && output !== null && "error" in output;
}

function StepText({ text, className }: { text: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG_TEXT;
  return (
    <div className={cn("text-xs leading-5 text-neutral-600", className)}>
      <p className={cn("break-words", long && !open && "line-clamp-3")}>
        {text}
      </p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="font-medium text-ink underline underline-offset-2"
        >
          {open ? "Ringkas" : "Selengkapnya"}
        </button>
      )}
    </div>
  );
}

function TimelineEntry({
  entry: { first, result },
  running,
  decision,
  last,
}: {
  entry: Entry;
  running: boolean;
  decision: boolean;
  last: boolean;
}) {
  const isTool =
    first.step_type === "TOOL_CALL" || first.step_type === "TOOL_RESULT";
  const outcome = first.step_type === "TOOL_CALL" ? result : first;
  const failed =
    first.step_type === "ERROR" || (isTool && hasError(outcome?.tool_output));
  const pending = isTool && !outcome;
  const checkpoint = first.step_type === "CHECKPOINT";

  const title = isTool
    ? (TOOL_TITLE[first.tool_name ?? ""] ?? first.tool_name)
    : checkpoint
      ? decision
        ? "Keputusan penjual"
        : "Berhenti untuk diperiksa"
      : failed
        ? "Terjadi masalah"
        : "Agen menimbang";
  const Icon =
    pending && running
      ? Loader2
      : isTool
        ? Wrench
        : checkpoint
          ? ShieldCheck
          : failed
            ? X
            : Lightbulb;

  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {!last && (
        <span
          className="absolute top-9 bottom-1 left-4 w-px bg-neutral-200"
          aria-hidden
        />
      )}
      <span
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
          failed
            ? "bg-red-100 text-red-700"
            : checkpoint
              ? "bg-amber-100 text-amber-900"
              : "bg-neutral-200/70"
        )}
        aria-hidden
      >
        <Icon
          className={cn("h-4 w-4", pending && running && "animate-spin")}
          strokeWidth={1.75}
        />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium">{title}</p>
          {outcome?.duration_ms != null && (
            <span className="shrink-0 text-xs text-ink-soft">
              {formatSeconds(outcome.duration_ms)}
            </span>
          )}
        </div>
        {isTool ? (
          <>
            <code className="block font-mono text-xs break-all text-ink-soft">
              {first.tool_name}
            </code>
            {outcome && (
              <div className="flex gap-1.5">
                {failed ? (
                  <X className="mt-1 h-3 w-3 shrink-0 text-red-700" aria-hidden />
                ) : (
                  <Check
                    className="mt-1 h-3 w-3 shrink-0 text-green-700"
                    aria-hidden
                  />
                )}
                <StepText
                  text={outcome.content}
                  className={cn("min-w-0", failed && "text-red-700")}
                />
              </div>
            )}
            <details className="mt-0.5 text-xs">
              <summary className="w-fit cursor-pointer text-ink-soft hover:text-ink">
                Lihat data
              </summary>
              {first.tool_input != null && (
                <ToolCallBlock label="Masukan" data={first.tool_input} />
              )}
              {outcome?.tool_output != null && (
                <ToolCallBlock label="Hasil" data={outcome.tool_output} />
              )}
            </details>
          </>
        ) : (
          <StepText
            text={first.content}
            className={failed ? "text-red-700" : undefined}
          />
        )}
      </div>
    </li>
  );
}

export function TraceTimeline({
  steps,
  running,
}: {
  steps: TraceStep[];
  running: boolean;
}) {
  const entries = groupSteps(steps);
  const waiting =
    running &&
    entries.every(
      (entry) => entry.first.step_type !== "TOOL_CALL" || entry.result
    );
  // Titik henti pertama milik agen, sesudahnya catatan keputusan penjual.
  const stop = entries.findIndex((e) => e.first.step_type === "CHECKPOINT");
  return (
    <ol aria-live={running ? "polite" : undefined}>
      {entries.map((entry, index) => (
        <TimelineEntry
          key={entry.first.step_index}
          entry={entry}
          running={running}
          decision={index > stop}
          last={index === entries.length - 1 && !waiting}
        />
      ))}
      {waiting && (
        <li className="flex items-center gap-3 text-sm text-neutral-600">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-200/70"
            aria-hidden
          >
            <Loader2 className="h-4 w-4 animate-spin" />
          </span>
          Agen sedang berpikir
        </li>
      )}
    </ol>
  );
}
