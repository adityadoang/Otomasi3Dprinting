import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { llmOverrideSchema, type LlmOverride } from "@/lib/agent/llm-override";
import { startOrderAgentRun } from "@/lib/agent/start-order-agent";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { checkAgentRunRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const uuidSchema = z.string().uuid();
const startRunBodySchema = z
  .object({
    llm_config: llmOverrideSchema.optional(),
  })
  .optional();

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const forwardedFor = request.headers.get("x-forwarded-for");
    const ip = forwardedFor?.split(",")[0]?.trim() || "local";
    const rateCheck = checkAgentRunRateLimit(ip);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: `Terlalu banyak permintaan menjalankan agen. Coba lagi dalam ${rateCheck.retryAfterSeconds} detik.`,
          },
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateCheck.retryAfterSeconds),
          },
        }
      );
    }

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "ID pesanan harus berupa UUID yang valid.",
          },
        },
        { status: 400 }
      );
    }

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

      const parsedBody = startRunBodySchema.safeParse(parsedJson);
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

    const result = await startOrderAgentRun(id, llmOverride);
    return NextResponse.json(result, { status: 202 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
