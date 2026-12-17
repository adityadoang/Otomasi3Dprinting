import { previewModelName } from "@/lib/agent/config";
import type { LlmOverride } from "@/lib/agent/llm-override";
import { runAgent } from "@/lib/agent/orchestrator";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { resetDemoData } from "./seed-data";

export async function triggerDemoReset(): Promise<{
  status: "ok";
  message: string;
}> {
  await resetDemoData(db);
  return {
    status: "ok",
    message: "Data demo berhasil dikembalikan ke kondisi awal.",
  };
}

export async function runDemoScenario(llmOverride?: LlmOverride): Promise<{
  order_id: string;
  order_code: string;
  run_id: string;
  status: "RUNNING";
  stream_url: string;
}> {
  let targetOrder = await db.order.findUnique({
    where: { order_code: "ORD-2026-0002" },
  });

  if (!targetOrder) {
    await resetDemoData(db);
    targetOrder = await db.order.findUnique({
      where: { order_code: "ORD-2026-0002" },
    });
  }

  if (!targetOrder) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      "Pesanan skenario demo ORD-2026-0002 tidak ditemukan.",
      404
    );
  }

  const orderId = targetOrder.id;
  const modelName = previewModelName(llmOverride);

  const agentRun = await db.$transaction(async (tx) => {
    const existingQuotations = await tx.quotation.findMany({
      where: { order_id: orderId },
      select: {
        id: true,
        status: true,
        material_code: true,
        color_name: true,
        filament_grams_total: true,
      },
    });

    // Restore reserved filament grams if a previous demo run was approved
    for (const q of existingQuotations) {
      if (q.status === "SENT_READY" || q.status === "APPROVED") {
        const filament = await tx.filament.findFirst({
          where: {
            material_code: q.material_code,
            color_name: q.color_name,
          },
        });
        if (filament) {
          const nextReserved = Math.max(
            0,
            Number(filament.reserved_grams) - Number(q.filament_grams_total)
          );
          await tx.filament.update({
            where: { id: filament.id },
            data: { reserved_grams: nextReserved },
          });
        }
      }
    }

    await tx.machineSchedule.deleteMany({
      where: { order_id: orderId },
    });

    await tx.quotation.deleteMany({
      where: { order_id: orderId },
    });

    const oldRuns = await tx.agentRun.findMany({
      where: { order_id: orderId },
      select: { id: true },
    });
    if (oldRuns.length > 0) {
      await tx.agentExecutionLog.deleteMany({
        where: { run_id: { in: oldRuns.map((r) => r.id) } },
      });
    }

    await tx.agentRun.deleteMany({
      where: { order_id: orderId },
    });

    await tx.order.update({
      where: { id: orderId },
      data: { status: "PROCESSING" },
    });

    return tx.agentRun.create({
      data: {
        order_id: orderId,
        status: "RUNNING",
        model_name: modelName,
      },
    });
  });

  void runAgent({ runId: agentRun.id, orderId, llmOverride });

  return {
    order_id: orderId,
    order_code: targetOrder.order_code,
    run_id: agentRun.id,
    status: "RUNNING",
    stream_url: `/api/agent-runs/${agentRun.id}/stream`,
  };
}
