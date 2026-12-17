import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSeller } from "@/lib/auth/current-user";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { getAgentRunDetail } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const uuidSchema = z.string().uuid();
const POLL_INTERVAL_MS = 500;
const MAX_STREAM_MS = 90_000;

function formatSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ runId: string }> }
) {
  try {
    await requireSeller();
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }

  const { runId } = await context.params;
  if (!uuidSchema.safeParse(runId).success) {
    return NextResponse.json(
      {
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: "ID run harus berupa UUID yang valid.",
        },
      },
      { status: 400 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let lastStepIndex = -1;
      let lastStatus: string | null = null;
      let closed = false;
      const startedAt = Date.now();

      const closeStream = () => {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        }
      };

      const onAbort = () => {
        closeStream();
      };
      request.signal.addEventListener("abort", onAbort);

      try {
        while (!closed && !request.signal.aborted) {
          const run = await getAgentRunDetail(runId);

          for (const log of run.logs) {
            if (log.step_index > lastStepIndex) {
              controller.enqueue(
                encoder.encode(formatSseEvent("log", log))
              );
              lastStepIndex = log.step_index;
            }
          }

          if (run.status !== lastStatus) {
            lastStatus = run.status;
            controller.enqueue(
              encoder.encode(
                formatSseEvent("status", {
                  run_id: run.run_id,
                  status: run.status,
                  quotation_id: run.quotation_id,
                  failure_reason: run.failure_reason,
                })
              )
            );
          }

          if (run.status !== "RUNNING") {
            controller.enqueue(
              encoder.encode(formatSseEvent("done", { run_id: run.run_id }))
            );
            closeStream();
            break;
          }

          if (Date.now() - startedAt > MAX_STREAM_MS) {
            controller.enqueue(
              encoder.encode(formatSseEvent("done", { run_id: run.run_id }))
            );
            closeStream();
            break;
          }

          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, POLL_INTERVAL_MS);
            request.signal.addEventListener(
              "abort",
              () => {
                clearTimeout(timer);
                resolve();
              },
              { once: true }
            );
          });
        }
      } catch (err: unknown) {
        if (!closed) {
          const message =
            err instanceof Error ? err.message : "Gagal membaca stream agen.";
          controller.enqueue(
            encoder.encode(
              formatSseEvent("error", {
                error: { code: ERROR_CODES.DB_UNAVAILABLE, message },
              })
            )
          );
          closeStream();
        }
      } finally {
        request.signal.removeEventListener("abort", onAbort);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
