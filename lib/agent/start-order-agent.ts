import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { previewModelName, resolveModel, STALE_RUN_MS } from "./config";
import type { LlmOverride } from "./llm-override";

/** Pesanan PROCESSING boleh diulang bila tidak ada run yang masih hidup. */
export function isRunAbandoned(
  latestRun: { status: string; started_at: Date } | undefined,
  now = Date.now()
): boolean {
  return (
    !latestRun ||
    latestRun.status === "FAILED" ||
    (latestRun.status === "RUNNING" &&
      now - latestRun.started_at.getTime() > STALE_RUN_MS)
  );
}

/** Menyiapkan run baru. Pemanggil wajib menjalankan runAgent lewat after(). */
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
    (order.status === "PROCESSING" && isRunAbandoned(latestRun));

  if (!canStart) {
    throw new AppError(
      ERROR_CODES.INVALID_STATE,
      `Pesanan berstatus ${order.status} dan tidak dapat menjalankan agen saat ini.`,
      409
    );
  }

  const modelName = previewModelName(llmOverride);

  const agentRun = await db.$transaction(async (tx) => {
    // Hanya satu permintaan yang menang bila tombolnya ditekan bersamaan.
    const { count } = await tx.order.updateMany({
      where: { id: order.id, status: order.status, updated_at: order.updated_at },
      data: { status: "PROCESSING" },
    });
    if (count === 0) {
      throw new AppError(
        ERROR_CODES.INVALID_STATE,
        "Agen baru saja dijalankan untuk pesanan ini. Muat ulang halamannya.",
        409
      );
    }

    await tx.agentRun.updateMany({
      where: { order_id: order.id, status: "RUNNING" },
      data: {
        status: "FAILED",
        failure_reason: "Run terputus sebelum selesai.",
        finished_at: new Date(),
      },
    });

    return tx.agentRun.create({
      data: {
        order_id: order.id,
        status: "RUNNING",
        model_name: modelName,
      },
    });
  });

  return {
    run_id: agentRun.id,
    status: "RUNNING",
    stream_url: `/api/agent-runs/${agentRun.id}/stream`,
  };
}

// Pendaftaran terbuka untuk umum, jadi pemakaian kuota AI per akun dibatasi.
const MAX_UNPAID_AUTO_RUNS = 10;

/** Agen langsung menghitung pesanan pembeli; null berarti menunggu penjual. */
export async function startAgentForBuyer(orderId: string, customerId: string) {
  try {
    const { order_code } = await db.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { order_code: true },
    });
    // Dihitung menurut nomor pesanan supaya pesanan serentak tidak saling lolos.
    const unpaid = await db.order.count({
      where: {
        customer_id: customerId,
        order_code: { lte: order_code },
        status: {
          in: ["DRAFT", "PROCESSING", "AWAITING_APPROVAL", "AWAITING_PAYMENT"],
        },
      },
    });
    if (unpaid > MAX_UNPAID_AUTO_RUNS) {
      return null;
    }
    resolveModel();
    return await startOrderAgentRun(orderId);
  } catch (err: unknown) {
    console.error(`Agen belum berjalan untuk pesanan ${orderId}:`, err);
    return null;
  }
}
