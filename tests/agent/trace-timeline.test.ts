import { describe, expect, it } from "vitest";
import {
  groupSteps,
  type TraceStep,
} from "@/components/agent-trace/TraceTimeline";

function step(
  step_index: number,
  step_type: TraceStep["step_type"],
  tool_name: string | null = null
): TraceStep {
  return {
    run_id: "run",
    step_index,
    step_type,
    content: "",
    tool_name,
    tool_input: null,
    tool_output: null,
    duration_ms: null,
  };
}

describe("groupSteps", () => {
  it("menyatukan panggilan paralel dengan hasilnya masing-masing", () => {
    const entries = groupSteps([
      step(0, "THOUGHT"),
      step(1, "TOOL_CALL", "stok"),
      step(2, "TOOL_CALL", "jadwal"),
      step(3, "TOOL_RESULT", "jadwal"),
      step(4, "TOOL_RESULT", "stok"),
      step(5, "TOOL_CALL", "stok"),
    ]);
    expect(
      entries.map((e) => [e.first.step_index, e.result?.step_index ?? null])
    ).toEqual([
      [0, null],
      [1, 4],
      [2, 3],
      [5, null],
    ]);
  });
});
