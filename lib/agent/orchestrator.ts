import type { Prisma } from "@prisma/client";
import {
  generateText,
  stepCountIs,
  type Tool,
  type ToolExecutionOptions,
} from "ai";
import { forSeller } from "@/lib/customers/privacy";
import { db } from "@/lib/db";
import { toWibIso } from "@/lib/utils/time";
import { AGENT_CONFIG, resolveModel, resolveTemperature } from "./config";
import type { LlmOverride } from "./llm-override";
import { appendLog } from "./logger";
import { summarizeToolResult } from "./summarize-result";
import { SYSTEM_PROMPT } from "./system-prompt";
import { createAgentTools } from "./tools";

type ToolRecord = {
  tool_name: string;
  tool_output: unknown;
};

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  return (
    err.name === "AbortError" ||
    err.name === "TimeoutError" ||
    err.message.toLowerCase().includes("timeout") ||
    err.message.toLowerCase().includes("aborted")
  );
}

export async function runAgent(params: {
  runId: string;
  orderId: string;
  llmOverride?: LlmOverride;
}): Promise<{
  status: "AWAITING_APPROVAL" | "FAILED";
  modelName: string;
  quotationId?: string;
  error?: string;
}> {
  let stepIndex = 0;
  let logChain: Promise<void> = Promise.resolve();
  const toolRecords: ToolRecord[] = [];
  let totalToolCalls = 0;

  const enqueueLog = (fn: (idx: number) => Promise<unknown>): Promise<void> => {
    const allocatedIndex = stepIndex++;
    logChain = logChain.then(async () => {
      await fn(allocatedIndex);
    });
    return logChain;
  };

  let modelConfig: ReturnType<typeof resolveModel>;
  try {
    modelConfig = resolveModel(params.llmOverride);
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "API key model AI belum dikonfigurasi di .env.local.";
    await enqueueLog((idx) => appendLog(params.runId, idx, "ERROR", message));
    await db.$transaction([
      db.agentRun.update({
        where: { id: params.runId },
        data: {
          status: "FAILED",
          failure_reason: message.slice(0, 255),
          finished_at: new Date(),
        },
      }),
      db.order.updateMany({
        where: { id: params.orderId, status: "PROCESSING" },
        data: { status: "NEEDS_REVISION" },
      }),
    ]);
    return {
      status: "FAILED",
      modelName: "unconfigured",
      error: message,
    };
  }

  const order = await db.order.findUnique({
    where: { id: params.orderId },
    include: {
      customer: true,
      model_file: true,
      quotations: {
        where: { status: "REJECTED" },
        orderBy: { created_at: "desc" },
        take: 1,
        select: { reject_reason: true },
      },
    },
  });

  if (!order) {
    const message = `Pesanan ${params.orderId} tidak ditemukan.`;
    await enqueueLog((idx) => appendLog(params.runId, idx, "ERROR", message));
    await db.agentRun.update({
      where: { id: params.runId },
      data: {
        status: "FAILED",
        failure_reason: message,
        finished_at: new Date(),
      },
    });
    return {
      status: "FAILED",
      modelName: modelConfig.modelName,
      error: message,
    };
  }

  await db.agentRun.update({
    where: { id: params.runId },
    data: { model_name: modelConfig.modelName.slice(0, 50) },
  });

  const orderContext = {
    order_code: order.order_code,
    customer_name: forSeller(order.customer).name,
    material_code: order.material_code,
    requested_color: order.color_request ?? order.color_name,
    quantity: order.quantity,
    post_processing: order.post_processing,
    deadline_iso: toWibIso(order.deadline),
    current_time_iso: toWibIso(new Date()),
    notes: order.notes,
    previous_rejection: order.quotations[0]?.reject_reason ?? null,
    model_file: order.model_file
      ? {
          file_id: order.model_file.id,
          original_name: order.model_file.original_name,
          file_format: order.model_file.file_format,
          geometry_metadata: order.model_file.geometry_metadata,
        }
      : null,
  };

  const userPrompt = [
    "Proses pesanan berikut menjadi draf quotation PENDING_APPROVAL:",
    JSON.stringify(orderContext, null, 2),
    order.model_file
      ? "Gunakan parse_3d_model_metadata terlebih dahulu dengan file_id yang tersedia."
      : "Pesanan ini belum memiliki file 3D. Panggil generate_3d_model_with_sculta terlebih dahulu untuk membuat model 3D watertight dalam satuan mm sesuai deskripsi di notes (atau bentuk dasar yang sesuai jika notes singkat), lalu lanjutkan ke estimasi dan quotation.",
  ].join("\n\n");

  function wrapTool<INPUT, OUTPUT>(
    toolName: string,
    target: Tool<INPUT, OUTPUT>
  ): Tool<INPUT, OUTPUT> {
    return {
      ...target,
      execute: async (args: INPUT, options: ToolExecutionOptions) => {
        totalToolCalls += 1;
        await enqueueLog((idx) =>
          appendLog(params.runId, idx, "TOOL_CALL", `Memanggil ${toolName}`, {
            tool_name: toolName,
            tool_input: args as Prisma.InputJsonValue,
          })
        );

        const startMs = Date.now();
        const result = (await target.execute!(args, options)) as OUTPUT;
        const durationMs = Date.now() - startMs;

        toolRecords.push({
          tool_name: toolName,
          tool_output: result,
        });

        await enqueueLog((idx) =>
          appendLog(
            params.runId,
            idx,
            "TOOL_RESULT",
            summarizeToolResult(toolName, result),
            {
              tool_name: toolName,
              tool_output: result as Prisma.InputJsonValue,
              duration_ms: durationMs,
            }
          )
        );

        return result;
      },
    } as Tool<INPUT, OUTPUT>;
  }

  const agentTools = createAgentTools(params);
  const loggedTools = {
    generate_3d_model_with_sculta: wrapTool(
      "generate_3d_model_with_sculta",
      agentTools.generate_3d_model_with_sculta
    ),
    parse_3d_model_metadata: wrapTool(
      "parse_3d_model_metadata",
      agentTools.parse_3d_model_metadata
    ),
    recommend_filament_material: wrapTool(
      "recommend_filament_material",
      agentTools.recommend_filament_material
    ),
    calculate_print_estimate: wrapTool(
      "calculate_print_estimate",
      agentTools.calculate_print_estimate
    ),
    check_filament_inventory: wrapTool(
      "check_filament_inventory",
      agentTools.check_filament_inventory
    ),
    find_available_printer_slot: wrapTool(
      "find_available_printer_slot",
      agentTools.find_available_printer_slot
    ),
    calculate_printing_cost: wrapTool(
      "calculate_printing_cost",
      agentTools.calculate_printing_cost
    ),
    create_pending_quotation: wrapTool(
      "create_pending_quotation",
      agentTools.create_pending_quotation
    ),
  };

  async function invokeLlm() {
    return generateText({
      model: modelConfig.model,
      system: SYSTEM_PROMPT,
      prompt: userPrompt,
      tools: loggedTools,
      stopWhen: stepCountIs(AGENT_CONFIG.maxSteps),
      temperature: resolveTemperature(modelConfig.modelName),
      abortSignal: AbortSignal.timeout(AGENT_CONFIG.requestTimeoutMs),
      onStepFinish: async (step) => {
        const thoughtText = step.text?.trim();
        if (thoughtText) {
          await enqueueLog((idx) =>
            appendLog(params.runId, idx, "THOUGHT", thoughtText)
          );
        }
      },
    });
  }

  async function finishAtCheckpoint(
    quotationId: string,
    totalTokens: number | null
  ) {
    await enqueueLog((idx) =>
      appendLog(
        params.runId,
        idx,
        "CHECKPOINT",
        "Penawaran siap diperiksa. Pembeli belum menerima harga apa pun."
      )
    );

    await db.agentRun.updateMany({
      where: { id: params.runId, status: "RUNNING" },
      data: {
        status: "AWAITING_APPROVAL",
        model_name: modelConfig.modelName.slice(0, 50),
        total_tokens: totalTokens,
        checkpoint_state: {
          quotation_id: quotationId,
          tool_outputs: toolRecords,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    return {
      status: "AWAITING_APPROVAL" as const,
      modelName: modelConfig.modelName,
      quotationId,
    };
  }

  try {
    let result: Awaited<ReturnType<typeof invokeLlm>>;
    try {
      result = await invokeLlm();
    } catch (firstErr: unknown) {
      if (isTimeoutError(firstErr)) {
        await enqueueLog((idx) =>
          appendLog(
            params.runId,
            idx,
            "THOUGHT",
            "Model AI terlalu lama menjawab. Dicoba sekali lagi."
          )
        );
        result = await invokeLlm();
      } else {
        throw firstErr;
      }
    }

    await logChain;

    const createdQuotation = await db.quotation.findUnique({
      where: { agent_run_id: params.runId },
    });

    if (createdQuotation) {
      return await finishAtCheckpoint(
        createdQuotation.id,
        result.totalUsage?.totalTokens ?? null
      );
    }

    const failureReason =
      totalToolCalls >= AGENT_CONFIG.maxSteps
        ? "Agen berhenti karena langkahnya sudah terlalu banyak."
        : "Agen selesai tanpa menyusun penawaran.";

    await enqueueLog((idx) =>
      appendLog(params.runId, idx, "ERROR", failureReason)
    );

    await db.$transaction([
      db.agentRun.updateMany({
        where: { id: params.runId, status: "RUNNING" },
        data: {
          status: "FAILED",
          failure_reason: failureReason.slice(0, 255),
          total_tokens: result.totalUsage?.totalTokens ?? null,
          finished_at: new Date(),
        },
      }),
      db.order.updateMany({
        where: { id: params.orderId, status: "PROCESSING" },
        data: { status: "NEEDS_REVISION" },
      }),
    ]);

    return {
      status: "FAILED",
      modelName: modelConfig.modelName,
      error: failureReason,
    };
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Eksekusi agen mengalami kegagalan tak terduga.";

    // Model bisa gagal setelah draf tersimpan (misalnya saat menulis penutup).
    // Draf itu tetap sah, jadi lanjutkan ke persetujuan alih-alih menandai gagal.
    const savedQuotation = await db.quotation
      .findUnique({ where: { agent_run_id: params.runId } })
      .catch(() => null);
    if (savedQuotation) {
      return await finishAtCheckpoint(savedQuotation.id, null);
    }

    await enqueueLog((idx) =>
      appendLog(params.runId, idx, "ERROR", message)
    ).catch(() => undefined);

    await db.$transaction([
      db.agentRun.updateMany({
        where: { id: params.runId, status: "RUNNING" },
        data: {
          status: "FAILED",
          failure_reason: message.slice(0, 255),
          finished_at: new Date(),
        },
      }),
      db.order.updateMany({
        where: { id: params.orderId, status: "PROCESSING" },
        data: { status: "NEEDS_REVISION" },
      }),
    ]);

    return {
      status: "FAILED",
      modelName: modelConfig.modelName,
      error: message,
    };
  }
}
