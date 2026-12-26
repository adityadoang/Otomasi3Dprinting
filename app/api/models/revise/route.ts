import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { llmOverrideSchema, type LlmOverride } from "@/lib/agent/llm-override";
import { readJson } from "@/lib/api/body";
import { requireUser } from "@/lib/auth/current-user";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { assertCanReadFile, claimModelFile } from "@/lib/files/access";
import type { PrintabilityReport } from "@/lib/geometry/postprocess-types";
import { checkRateLimit } from "@/lib/rate-limit";
import { reviseModel } from "@/lib/sculta/revise-model";
import { FILE_URL_PREFIX } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 300;

const reviseRequestSchema = z.object({
  base_file_id: z.string().nullable().optional(),
  base_stl_url: z
    .string()
    .min(1)
    .refine(
      (val) => val.startsWith(FILE_URL_PREFIX) || val.startsWith("/seed/"),
      "URL file STL dasar tidak valid."
    ),
  base_original_name: z.string().max(255).optional(),
  base_sculta_pipe: z.string().max(50_000).nullable().optional(),
  base_prompt: z.string().max(2000).nullable().optional(),
  base_engine: z.enum(["sculta", "neural"]).default("sculta"),
  base_bounding_box_mm: z
    .object({
      x: z.number(),
      y: z.number(),
      z: z.number(),
    })
    .nullable()
    .optional(),
  base_printability: z.record(z.unknown()).nullable().optional(),
  revision_instruction: z.string().max(1000).optional().default(""),
  current_version: z.number().int().min(1).max(100).optional().default(1),
  history: z
    .array(
      z.object({
        version: z.number().int().min(1),
        instruction: z.string().max(1000),
        mode: z
          .enum(["instant_postprocess", "sculta_patch", "neural_regen"])
          .optional(),
      })
    )
    .max(20)
    .optional(),
  width_mm: z.number().min(5).max(500).optional(),
  depth_mm: z.number().min(5).max(500).optional(),
  height_mm: z.number().min(5).max(500).optional(),
  proportional: z.boolean().optional(),
  voxel_fallback: z.boolean().optional(),
  llm_config: z.unknown().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser();
    const rateCheck = checkRateLimit(`model-revise:${user.id}`);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: `Terlalu banyak permintaan revisi model. Coba lagi dalam ${rateCheck.retryAfterSeconds} detik.`,
          },
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateCheck.retryAfterSeconds) },
        }
      );
    }

    const rawBody = await readJson(request);
    const parsed = reviseRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message:
              parsed.error.issues[0]?.message ?? "Payload revisi tidak valid.",
          },
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (data.base_stl_url.startsWith(FILE_URL_PREFIX)) {
      await assertCanReadFile(
        user,
        data.base_stl_url.slice(FILE_URL_PREFIX.length)
      );
    }
    const hasDims =
      data.width_mm !== undefined ||
      data.depth_mm !== undefined ||
      data.height_mm !== undefined;

    if (
      !data.revision_instruction.trim() &&
      !hasDims &&
      !data.voxel_fallback
    ) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message:
              "Isi instruksi revisi, target dimensi mm, atau aktifkan voxel remesh.",
          },
        },
        { status: 400 }
      );
    }

    let llmOverride: LlmOverride | undefined;
    if (user.role === "SELLER" && data.llm_config) {
      const parsedLlm = llmOverrideSchema.safeParse(data.llm_config);
      if (!parsedLlm.success) {
        return NextResponse.json(
          {
            error: {
              code: ERROR_CODES.VALIDATION_ERROR,
              message: "Konfigurasi API key LLM tidak valid.",
            },
          },
          { status: 400 }
        );
      }
      llmOverride = parsedLlm.data;
    }

    const revised = await reviseModel({
      baseFileId: data.base_file_id,
      baseStlUrl: data.base_stl_url,
      baseOriginalName: data.base_original_name,
      baseScultaPipe: data.base_sculta_pipe,
      basePrompt: data.base_prompt,
      baseEngine: data.base_engine,
      baseBoundingBoxMm: data.base_bounding_box_mm,
      basePrintability: (data.base_printability as PrintabilityReport | null) ?? null,
      revisionInstruction: data.revision_instruction,
      currentVersion: data.current_version,
      history: data.history,
      targetDimensions: hasDims
        ? {
            width_mm: data.width_mm,
            depth_mm: data.depth_mm,
            height_mm: data.height_mm,
            proportional: data.proportional ?? true,
          }
        : undefined,
      enableVoxelFallback: data.voxel_fallback,
      llmOverride,
    });

    await claimModelFile(revised.file_id, user.id);
    return NextResponse.json(revised, { status: 201 });
  } catch (err: unknown) {
    const errObj =
      err && typeof err === "object"
        ? (err as {
            name?: unknown;
            message?: unknown;
            statusCode?: unknown;
            url?: unknown;
            responseBody?: unknown;
          })
        : null;
    let host: string | undefined;
    if (typeof errObj?.url === "string") {
      try {
        host = new URL(errObj.url).host;
      } catch {
        host = undefined;
      }
    }
    console.error("[POST /api/models/revise]", {
      name: errObj?.name,
      message: errObj?.message,
      statusCode: errObj?.statusCode,
      host,
      responseBody:
        typeof errObj?.responseBody === "string"
          ? errObj.responseBody.slice(0, 300)
          : undefined,
    });
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
