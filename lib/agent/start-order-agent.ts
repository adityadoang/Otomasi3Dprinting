import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { previewModelName } from "./config";
import type { LlmOverride } from "./llm-override";
import { runAgent } from "./orchestrator";

export async function startOrderAgentRun(
  orderId: string,
  llmOverride?: LlmOverride
): Promise<{
  run_id: string;
  status: "RUNNING";
  stream_url: string;
}> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      agent_runs: {
        orderBy: { started_at: "desc" },
        take: 1,
      },
    },
  });

  if (!order) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Pesanan tidak ditemukan.", 404);
  }

  const latestRun = order.agent_runs[0];
  const canStart =
    order.status === "DRAFT" ||
    order.status === "NEEDS_REVISION" ||
    (order.status === "PROCESSING" && latestRun?.status === "FAILED");

  if (!canStart) {
    throw new AppError(
      ERROR_CODES.INVALID_STATE,
      `Pesanan berstatus ${order.status} dan tidak dapat menjalankan agen saat ini.`,
      409
    );
  }

  const modelName = previewModelName(llmOverride);

  const agentRun = await db.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "PROCESSING" },
    });

    return tx.agentRun.create({
      data: {
        order_id: order.id,
        status: "RUNNING",
        model_name: modelName,
      },
    });
  });

  void runAgent({ runId: agentRun.id, orderId: order.id, llmOverride });

  return {
    run_id: agentRun.id,
    status: "RUNNING",
    stream_url: `/api/agent-runs/${agentRun.id}/stream`,
  };
}
