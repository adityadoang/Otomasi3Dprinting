"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity } from "lucide-react";
import { StatusBadge } from "./StatusBadge";
import { TraceStepCard, type TraceStep } from "./TraceStepCard";

type AgentTracePanelProps = {
  runId: string;
  initialStatus?: string;
  initialSteps?: TraceStep[];
  onStatusChange?: (nextStatus: string) => void;
};

function mergeSteps(prev: TraceStep[], incoming: TraceStep[]): TraceStep[] {
  const map = new Map<number, TraceStep>();
  for (const step of prev) {
    map.set(step.step_index, step);
  }
  for (const step of incoming) {
    map.set(step.step_index, step);
  }
  return Array.from(map.values()).sort((a, b) => a.step_index - b.step_index);
}

export function AgentTracePanel({
  runId,
  initialStatus = "RUNNING",
  initialSteps = [],
  onStatusChange,
}: AgentTracePanelProps) {
  const [steps, setSteps] = useState<TraceStep[]>(initialSteps);
  const [status, setStatus] = useState<string>(initialStatus);
  const [isThinkingIdle, setIsThinkingIdle] = useState(
    initialStatus === "RUNNING"
  );
  const [lastLogAt, setLastLogAt] = useState<number>(() => Date.now());
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  useEffect(() => {
    setSteps(initialSteps);
    setStatus(initialStatus);
    setIsThinkingIdle(initialStatus === "RUNNING");
    setLastLogAt(Date.now());
  }, [runId, initialStatus, initialSteps]);

  const applyStatusUpdate = useCallback((nextStatus: string) => {
    setStatus((prev) => {
      if (prev !== nextStatus) {
        onStatusChangeRef.current?.(nextStatus);
      }
      return nextStatus;
    });
    if (nextStatus !== "RUNNING") {
      setIsThinkingIdle(false);
    }
  }, []);

  useEffect(() => {
    if (status !== "RUNNING") {
      setIsThinkingIdle(false);
      return;
    }

    const interval = setInterval(() => {
      if (Date.now() - lastLogAt >= 1500) {
        setIsThinkingIdle(true);
      }
    }, 300);

    return () => clearInterval(interval);
  }, [status, lastLogAt]);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let source: EventSource | null = null;

    const pollOnce = async () => {
      try {
        const res = await fetch(`/api/agent-runs/${runId}`, {
          cache: "no-store",
        });
        if (!res.ok || cancelled) {
          return;
        }
        const data = (await res.json()) as {
          status: string;
          logs: TraceStep[];
        };
        if (cancelled) {
          return;
        }
        setSteps((prev) => {
          const merged = mergeSteps(prev, data.logs ?? []);
          if (merged.length > prev.length) {
            setLastLogAt(Date.now());
            setIsThinkingIdle(false);
          }
          return merged;
        });
        applyStatusUpdate(data.status);

        if (data.status !== "RUNNING" && pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      } catch {
        // Ignore transient network errors during fallback polling
      }
    };

    const startPollingFallback = () => {
      if (pollTimer || cancelled) {
        return;
      }
      void pollOnce();
      pollTimer = setInterval(() => {
        void pollOnce();
      }, 2000);
    };

    if (initialStatus !== "RUNNING") {
      void pollOnce();
      return () => {
        cancelled = true;
      };
    }

    source = new EventSource(`/api/agent-runs/${runId}/stream`);

    source.addEventListener("log", (event) => {
      const step = JSON.parse((event as MessageEvent).data) as TraceStep;
      setSteps((prev) => mergeSteps(prev, [step]));
      setLastLogAt(Date.now());
      setIsThinkingIdle(false);
    });

    source.addEventListener("status", (event) => {
      const payload = JSON.parse((event as MessageEvent).data) as {
        status: string;
      };
      applyStatusUpdate(payload.status);
    });

    source.addEventListener("done", () => {
      source?.close();
      void pollOnce();
    });

    source.onerror = () => {
      source?.close();
      startPollingFallback();
    };

    return () => {
      cancelled = true;
      source?.close();
      if (pollTimer) {
        clearInterval(pollTimer);
      }
    };
  }, [runId, initialStatus, applyStatusUpdate]);

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }
    const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 40;
    shouldAutoScrollRef.current = nearBottom;
  }

  useEffect(() => {
    if (shouldAutoScrollRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [steps.length]);

  return (
    <aside className="flex h-full max-h-[calc(100vh-8rem)] w-full flex-col rounded-xl border bg-slate-50 shadow-xs lg:sticky lg:top-20 lg:w-[420px] lg:shrink-0">
      <header className="flex items-center justify-between border-b bg-white px-4 py-3 rounded-t-xl">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-sky-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            Jejak Eksekusi Agen
          </h2>
        </div>
        <StatusBadge status={status} />
      </header>

      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 space-y-3 overflow-y-auto p-4"
      >
        {steps.length === 0 && status !== "RUNNING" && (
          <p className="rounded-lg border border-dashed bg-white p-4 text-center text-xs text-muted-foreground">
            Belum ada langkah eksekusi tercatat untuk run ini.
          </p>
        )}

        {steps.map((step) => (
          <TraceStepCard
            key={`${step.run_id}-${step.step_index}`}
            step={step}
            runStatus={status}
          />
        ))}

        {status === "RUNNING" && isThinkingIdle && (
          <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800">
            <span className="inline-flex gap-1">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-sky-600 [animation-delay:-0.3s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-sky-600 [animation-delay:-0.15s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-sky-600" />
            </span>
            <span>Agen sedang berpikir...</span>
          </div>
        )}

        <div ref={bottomRef} />
      </div>
    </aside>
  );
}
