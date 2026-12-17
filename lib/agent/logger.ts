import type { LogStepType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export type LogExtra = {
  tool_name?: string | null;
  tool_input?: Prisma.InputJsonValue | null;
  tool_output?: Prisma.InputJsonValue | null;
  duration_ms?: number | null;
};

type LogClient = Pick<typeof db, "agentExecutionLog">;

function toJsonField(
  val: Prisma.InputJsonValue | null | undefined
): Prisma.InputJsonValue | undefined {
  if (val === undefined || val === null) {
    return undefined;
  }
  return val;
}

export async function appendLog(
  runId: string,
  stepIndex: number,
  stepType: LogStepType,
  content: string,
  extra?: LogExtra,
  client: LogClient = db
) {
  return client.agentExecutionLog.create({
    data: {
      run_id: runId,
      step_index: stepIndex,
      step_type: stepType,
      content,
      tool_name: extra?.tool_name ?? null,
      tool_input: toJsonField(extra?.tool_input),
      tool_output: toJsonField(extra?.tool_output),
      duration_ms: extra?.duration_ms ?? null,
    },
  });
}

export async function appendNextCheckpointLog(
  runId: string,
  content: string,
  extra?: LogExtra,
  client: LogClient = db
) {
  const latest = await client.agentExecutionLog.findFirst({
    where: { run_id: runId },
    orderBy: { step_index: "desc" },
    select: { step_index: true },
  });
  const nextIndex = (latest?.step_index ?? -1) + 1;
  return appendLog(runId, nextIndex, "CHECKPOINT", content, extra, client);
}
