import { previewModelName } from "@/lib/agent/config";
import type { LlmOverride } from "@/lib/agent/llm-override";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { wibDaysFromNow } from "@/lib/utils/wib-days";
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

/** Menyiapkan skenario demo. Pemanggil wajib menjalankan runAgent lewat after(). */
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
    // Stok yang masih dipesan skenario sebelumnya dikembalikan.
    const oldSchedules = await tx.machineSchedule.findMany({
      where: { order_id: orderId, filament_id: { not: null } },
    });
    for (const schedule of oldSchedules) {
      await tx.filament.update({
        where: { id: schedule.filament_id! },
        data: { reserved_grams: { decrement: schedule.reserved_grams } },
      });
    }
    await tx.payment.deleteMany({ where: { order_id: orderId } });
    await tx.refund.deleteMany({ where: { order_id: orderId } });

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
      data: {
        status: "PROCESSING",
        // Deadline digeser supaya skenario tetap bisa dijadwalkan kapan pun dijalankan.
        deadline: wibDaysFromNow(5, 17),
      },
    });

    return tx.agentRun.create({
      data: {
        order_id: orderId,
        status: "RUNNING",
        model_name: modelName,
      },
    });
  });

  return {
    order_id: orderId,
    order_code: targetOrder.order_code,
    run_id: agentRun.id,
    status: "RUNNING",
    stream_url: `/api/agent-runs/${agentRun.id}/stream`,
  };
}
