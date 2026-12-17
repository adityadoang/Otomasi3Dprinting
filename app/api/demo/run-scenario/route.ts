import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { llmOverrideSchema, type LlmOverride } from "@/lib/agent/llm-override";
import { runDemoScenario } from "@/lib/demo/run-demo-scenario";
import { isDemoModeEnabled } from "@/lib/env";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    let llmOverride: LlmOverride | undefined;
    const rawText = await request.text();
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
    return NextResponse.json(result, { status: 202 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
