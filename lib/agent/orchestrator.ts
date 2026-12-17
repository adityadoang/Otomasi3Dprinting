import type { Prisma } from "@prisma/client";
import {
  generateText,
  type StepResult,
  type ToolExecutionOptions,
} from "ai";
import type { z } from "zod";
import { db } from "@/lib/db";
import { AGENT_CONFIG, resolveModel } from "./config";
import type { LlmOverride } from "./llm-override";
import { appendLog } from "./logger";
import { SYSTEM_PROMPT } from "./system-prompt";
import { agentTools } from "./tools";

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

function summarizeToolResult(toolName: string, output: unknown): string {
  if (
    output !== null &&
    typeof output === "object" &&
    "error" in (output as Record<string, unknown>)
  ) {
    return `Tool ${toolName} mengembalikan error.`;
  }
  switch (toolName) {
    case "generate_3d_model_with_sculta":
      return "Model 3D berhasil dibuat dan dikompilasi dengan Sculta.";
    case "parse_3d_model_metadata":
      return "Metadata geometri model 3D berhasil dibaca.";
    case "calculate_print_estimate":
      return "Estimasi filamen dan durasi cetak diperoleh.";
    case "check_filament_inventory":
      return "Pemeriksaan stok filamen selesai.";
    case "find_available_printer_slot":
      return "Pencarian slot mesin cetak selesai.";
    case "calculate_printing_cost":
      return "Kalkulasi HPP dan harga jual selesai.";
    case "create_pending_quotation":
      return "Draf quotation PENDING_APPROVAL berhasil dibuat.";
    default:
      return "Hasil diterima.";
  }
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
    agent_run_id: params.runId,
    order_id: order.id,
    order_code: order.order_code,
    customer_name: order.customer.name,
    material_code: order.material_code,
    color_name: order.color_name,
    quantity: order.quantity,
    post_processing: order.post_processing,
    deadline_iso: order.deadline.toISOString(),
    current_time_iso: new Date().toISOString(),
    notes: order.notes,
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

  function wrapTool<P extends z.ZodTypeAny, R>(
    toolName: string,
    target: {
      description?: string;
      parameters: P;
      execute?: (args: z.infer<P>, options: ToolExecutionOptions) => PromiseLike<R>;
    }
  ) {
    return {
      description: target.description,
      parameters: target.parameters,
      execute: async (args: z.infer<P>, options: ToolExecutionOptions): Promise<R> => {
        totalToolCalls += 1;
        await enqueueLog((idx) =>
          appendLog(params.runId, idx, "TOOL_CALL", `Memanggil ${toolName}`, {
            tool_name: toolName,
            tool_input: args as Prisma.InputJsonValue,
          })
        );

        const startMs = Date.now();
        const result = await target.execute!(args, options);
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
    };
  }

  const loggedTools = {
    generate_3d_model_with_sculta: wrapTool(
      "generate_3d_model_with_sculta",
      agentTools.generate_3d_model_with_sculta
    ),
    parse_3d_model_metadata: wrapTool(
      "parse_3d_model_metadata",
      agentTools.parse_3d_model_metadata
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
      maxSteps: AGENT_CONFIG.maxSteps,
      temperature: AGENT_CONFIG.temperature,
      abortSignal: AbortSignal.timeout(AGENT_CONFIG.requestTimeoutMs),
      onStepFinish: async (step: StepResult<typeof loggedTools>) => {
        const thoughtText = step.text?.trim();
        if (thoughtText) {
          await enqueueLog((idx) =>
            appendLog(params.runId, idx, "THOUGHT", thoughtText)
          );
        }
      },
    });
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
            "Permintaan LLM mengalami timeout, mencoba ulang satu kali..."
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
      await enqueueLog((idx) =>
        appendLog(
          params.runId,
          idx,
          "CHECKPOINT",
          "Draf quotation siap dan menunggu persetujuan pemilik (Human-in-the-Loop)."
        )
      );

      await db.agentRun.update({
        where: { id: params.runId },
        data: {
          status: "AWAITING_APPROVAL",
          model_name: modelConfig.modelName.slice(0, 50),
          total_tokens: result.usage?.totalTokens ?? null,
          checkpoint_state: {
            quotation_id: createdQuotation.id,
            tool_outputs: toolRecords,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      return {
        status: "AWAITING_APPROVAL",
        modelName: modelConfig.modelName,
        quotationId: createdQuotation.id,
      };
    }

    const failureReason =
      totalToolCalls >= AGENT_CONFIG.maxSteps
        ? "MAX_STEPS_EXCEEDED"
        : "Agen selesai tanpa menghasilkan draf quotation.";

    await enqueueLog((idx) =>
      appendLog(params.runId, idx, "ERROR", failureReason)
    );

    await db.$transaction([
      db.agentRun.update({
        where: { id: params.runId },
        data: {
          status: "FAILED",
          failure_reason: failureReason.slice(0, 255),
          total_tokens: result.usage?.totalTokens ?? null,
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
    await enqueueLog((idx) =>
      appendLog(params.runId, idx, "ERROR", message)
    ).catch(() => undefined);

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
      modelName: modelConfig.modelName,
      error: message,
    };
  }
}
