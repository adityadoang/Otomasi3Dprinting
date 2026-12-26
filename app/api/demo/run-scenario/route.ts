import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { llmOverrideSchema, type LlmOverride } from "@/lib/agent/llm-override";
import { runAgent } from "@/lib/agent/orchestrator";
import { readText } from "@/lib/api/body";
import { requireSeller } from "@/lib/auth/current-user";
import { runDemoScenario } from "@/lib/demo/run-demo-scenario";
import { isDemoModeEnabled } from "@/lib/env";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Agen berjalan lewat after(), jadi durasinya ikut dihitung di sini.
export const maxDuration = 300;

const runDemoBodySchema = z
  .object({
    llm_config: llmOverrideSchema.optional(),
  })
  .optional();

export async function POST(request: NextRequest) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json(
      {
        error: {
          code: ERROR_CODES.NOT_FOUND,
          message: "Mode demo dinonaktifkan.",
        },
      },
      { status: 404 }
    );
  }

  try {
    const user = await requireSeller();
    const rateCheck = checkRateLimit(`agent:${user.id}`);
    if (!rateCheck.allowed) {
      throw new AppError(
        ERROR_CODES.RATE_LIMITED,
        `Terlalu banyak permintaan menjalankan agen. Coba lagi dalam ${rateCheck.retryAfterSeconds} detik.`,
        429
      );
    }

    let llmOverride: LlmOverride | undefined;
    const rawText = await readText(request);
    if (rawText.trim().length > 0) {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        return NextResponse.json(
          {
            error: {
              code: ERROR_CODES.VALIDATION_ERROR,
              message: "Body JSON tidak valid.",
            },
          },
          { status: 400 }
        );
      }

      const parsedBody = runDemoBodySchema.safeParse(parsedJson);
      if (!parsedBody.success) {
        return NextResponse.json(
          {
            error: {
              code: ERROR_CODES.VALIDATION_ERROR,
              message: "Konfigurasi API key LLM tidak valid.",
              details: { issues: parsedBody.error.flatten() },
            },
          },
          { status: 400 }
        );
      }
      llmOverride = parsedBody.data?.llm_config;
    }

    const result = await runDemoScenario(llmOverride);
    after(() =>
      runAgent({
        runId: result.run_id,
        orderId: result.order_id,
        llmOverride,
      })
    );
    return NextResponse.json(result, { status: 202 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
