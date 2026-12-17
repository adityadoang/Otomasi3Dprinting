"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Panel, PanelTitle } from "@/components/shared/ui";
import { StatusBadge } from "./StatusBadge";
import { TraceTimeline, type TraceStep } from "./TraceTimeline";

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
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  useEffect(() => {
    setSteps(initialSteps);
    setStatus(initialStatus);
  }, [runId, initialStatus, initialSteps]);

  const applyStatusUpdate = useCallback((nextStatus: string) => {
    setStatus((prev) => {
      if (prev !== nextStatus) {
        onStatusChangeRef.current?.(nextStatus);
      }
      return nextStatus;
    });
  }, []);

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
        setSteps((prev) => mergeSteps(prev, data.logs ?? []));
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
    });

    source.addEventListener("status", (event) => {
      const payload = JSON.parse((event as MessageEvent).data) as {
        status: string;
      };
      applyStatusUpdate(payload.status);
    });

    source.addEventListener("done", () => {
      source?.close();
      // Stream dibatasi 90 detik; bila agen masih jalan, lanjut dengan polling.
      startPollingFallback();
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

  return (
    <Panel>
      <PanelTitle aside={<StatusBadge status={status} />}>Jejak agen</PanelTitle>
      {steps.length === 0 && status !== "RUNNING" ? (
        <p className="text-sm text-neutral-600">
          Langkah agen untuk pesanan contoh ini tidak dicatat. Jalankan
          halaman Demo untuk melihat agen bekerja dari awal.
        </p>
      ) : (
        <TraceTimeline steps={steps} running={status === "RUNNING"} />
      )}
    </Panel>
  );
}
