import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { generateText } from "ai";
import {
  AGENT_CONFIG,
  resolveModel,
  resolveTemperature,
} from "@/lib/agent/config";
import type { LlmOverride } from "@/lib/agent/llm-override";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES, isOpaqueErrorMessage } from "@/lib/errors";
import { postprocessStlBuffer } from "@/lib/geometry/mesh-postprocessor";
import type {
  PrintabilityReport,
  TargetDimensionsInput,
} from "@/lib/geometry/postprocess-types";
import type { GeometryMetadata } from "@/lib/geometry/types";
import { newStoredName, saveFile } from "@/lib/storage";
import { type CompiledScultaResult, compileScultaPipe } from "./engine";
import {
  extractScultaCode,
  SCULTA_CRITIQUE_PROMPT,
  SCULTA_PIPE_SYSTEM_PROMPT,
  stripThinkTags,
  VISION_TO_CAD_SPEC_PROMPT,
} from "./prompt";

export type ScultaGeneratedMetadata = GeometryMetadata & {
  source: "sculta_ai";
  sculta_pipe: string;
  glb_url?: string | null;
  preview_image_url: string | null;
  reference_prompt?: string | null;
  reference_image_url?: string | null;
  part_names: string[];
};

export type SavedScultaModel = {
  file_id: string;
  original_name: string;
  file_format: string;
  size_bytes: number;
  stl_url: string;
  glb_url: string | null;
  preview_image_url: string | null;
  reference_image_url: string | null;
  sculta_pipe: string;
  geometry_metadata: ScultaGeneratedMetadata;
  printability: PrintabilityReport;
};

function sanitizeFileBase(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/\.stl$/i, "")
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned.slice(0, 48) || "model_sculta";
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const msg = err.message.toLowerCase();
  return (
    err.name === "TimeoutError" ||
    err.name === "AbortError" ||
    msg.includes("timeout") ||
    msg.includes("aborted")
  );
}

async function saveCompiledScultaModel(
  compiled: CompiledScultaResult,
  params: {
    scultaPipe: string;
    originalName: string;
    referencePrompt?: string | null;
    referenceImageUrl?: string | null;
    targetDimensions?: TargetDimensionsInput;
    enableVoxelFallback?: boolean;
  }
): Promise<SavedScultaModel> {
  const postprocessed = await postprocessStlBuffer({
    stlBuffer: compiled.stlBuffer,
    targetDimensions: params.targetDimensions,
    enableVoxelFallback: params.enableVoxelFallback ?? false,
  });

  const [stlUrl, glbUrl, previewImageUrl] = await Promise.all([
    saveFile(newStoredName(".stl"), postprocessed.stlBuffer),
    compiled.glbBuffer
      ? saveFile(newStoredName(".glb"), compiled.glbBuffer)
      : null,
    compiled.previewPngBuffer
      ? saveFile(newStoredName(".png", "-preview"), compiled.previewPngBuffer)
      : null,
  ]);

  const safeName = `${sanitizeFileBase(params.originalName)}.stl`;

  const metadata: ScultaGeneratedMetadata = {
    ...postprocessed.geometryMetadata,
    source: "sculta_ai",
    sculta_pipe: params.scultaPipe.trim(),
    glb_url: glbUrl,
    preview_image_url: previewImageUrl,
    reference_prompt: params.referencePrompt ?? null,
    reference_image_url: params.referenceImageUrl ?? null,
    part_names: compiled.partNames,
  };

  let created: {
    id: string;
    original_name: string;
    file_format: string;
    size_bytes: number;
  };
  try {
    created = await db.modelFile.create({
      data: {
        original_name: safeName,
        storage_path: stlUrl,
        file_format: postprocessed.geometryMetadata.format,
        size_bytes: postprocessed.stlBuffer.byteLength,
        geometry_metadata: metadata as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (err: unknown) {
    if (process.env.NODE_ENV !== "development") {
      throw err;
    }
    created = {
      id: crypto.randomUUID(),
      original_name: safeName,
      file_format: postprocessed.geometryMetadata.format,
      size_bytes: postprocessed.stlBuffer.byteLength,
    };
  }

  return {
    file_id: created.id,
    original_name: created.original_name,
    file_format: created.file_format,
    size_bytes: created.size_bytes,
    stl_url: stlUrl,
    glb_url: glbUrl,
    preview_image_url: previewImageUrl,
    reference_image_url: params.referenceImageUrl ?? null,
    sculta_pipe: metadata.sculta_pipe,
    geometry_metadata: metadata,
    printability: postprocessed.printability,
  };
}

export async function compileAndSaveScultaModel(params: {
  scultaPipe: string;
  originalName: string;
  referencePrompt?: string | null;
  referenceImageUrl?: string | null;
  targetDimensions?: TargetDimensionsInput;
  enableVoxelFallback?: boolean;
}): Promise<SavedScultaModel> {
  const compiled = await compileScultaPipe(params.scultaPipe);
  return saveCompiledScultaModel(compiled, params);
}

function isTransientProviderError(err: unknown): boolean {
  if (isTimeoutError(err) || !err || typeof err !== "object") {
    return false;
  }
  const obj = err as {
    statusCode?: unknown;
    isRetryable?: unknown;
    message?: unknown;
  };
  if (typeof obj.statusCode === "number") {
    if (obj.statusCode === 429 || (obj.statusCode >= 500 && obj.statusCode <= 599)) {
      return true;
    }
  }
  if (obj.isRetryable === true) {
    return true;
  }
  if (typeof obj.message === "string" && isOpaqueErrorMessage(obj.message)) {
    return true;
  }
  return false;
}

async function runLlmText(
  options: Parameters<typeof generateText>[0]
): Promise<string> {
  let result: Awaited<ReturnType<typeof generateText>>;
  try {
    result = await generateText(options);
  } catch (err: unknown) {
    if (!options.abortSignal?.aborted && isTransientProviderError(err)) {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      result = await generateText(options);
    } else {
      throw err;
    }
  }

  if (result.text.trim().length === 0) {
    throw new AppError(
      ERROR_CODES.AGENT_FAILED,
      "Model LLM mengembalikan respons kosong. Coba ulangi atau ganti model LLM.",
      502
    );
  }
  return result.text;
}

function buildCritiquePromptText(params: {
  cleanPrompt: string;
  visionSummary: string | null;
  code: string;
  compiled: CompiledScultaResult;
}): string {
  const bbox = params.compiled.geometryMetadata.bounding_box_mm;
  const lines = [
    params.cleanPrompt
      ? `Permintaan pengguna: ${params.cleanPrompt}`
      : "Permintaan pengguna: (dari gambar referensi)",
    params.visionSummary
      ? `Spesifikasi gambar referensi:\n${params.visionSummary}`
      : null,
    `Statistik kompilasi saat ini:`,
    `- Bounding box: ${bbox.x} x ${bbox.y} x ${bbox.z} mm`,
    `- Volume: ${params.compiled.geometryMetadata.volume_cm3} cm3 | Segitiga: ${params.compiled.geometryMetadata.triangle_count} | Watertight: ${params.compiled.geometryMetadata.is_watertight}`,
    `- Part: ${params.compiled.partNames.join(", ")}`,
    `- Lint: ${params.compiled.lint.text} (disjointPairs=${params.compiled.lint.disjointPairs})`,
    params.compiled.geometryMetadata.warnings.length > 0
      ? `- Peringatan: ${params.compiled.geometryMetadata.warnings.join("; ")}`
      : null,
    `- Ringkasan engine:\n${params.compiled.observationText}`,
    `Kode Sculta-Pipe saat ini:\n\`\`\`sculta\n${params.code}\n\`\`\``,
    `Tinjau ketepatan koordinat (lubang/kolor/gagang/teks harus sejajar), kualitas bentuk, proporsi, dan lint. Balas APPROVED jika sudah sangat baik, atau kembalikan kode Sculta-Pipe LENGKAP yang diperbaiki.`,
  ];
  return lines.filter(Boolean).join("\n\n");
}

function isCandidateBetterOrEqual(
  candidate: CompiledScultaResult,
  current: CompiledScultaResult
): boolean {
  if (candidate.geometryMetadata.volume_cm3 <= 0) {
    return false;
  }
  if (
    current.geometryMetadata.is_watertight &&
    !candidate.geometryMetadata.is_watertight
  ) {
    return false;
  }
  if (
    current.lint.disjointPairs === 0 &&
    candidate.lint.disjointPairs > 0
  ) {
    return false;
  }
  return true;
}

export async function generateModelFromReference(params: {
  prompt?: string;
  imageBuffer?: Buffer;
  imageMimeType?: string;
  referenceImageUrl?: string | null;
  llmOverride?: LlmOverride;
  targetDimensions?: TargetDimensionsInput;
  enableVoxelFallback?: boolean;
}): Promise<
  SavedScultaModel & {
    attempts: number;
    refined: boolean;
    model_name: string;
    vision_summary?: string | null;
  }
> {
  const cleanPrompt = params.prompt?.trim() ?? "";
  if (!cleanPrompt && !params.imageBuffer) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Harap isi deskripsi teks atau unggah gambar referensi terlebih dahulu.",
      400
    );
  }

  const generationStartedAt = Date.now();
  const modelConfig = resolveModel(params.llmOverride);
  const temperature = resolveTemperature(modelConfig.modelName);

  // Stage 1: When a reference image is provided, extract a structured CAD spec first.
  // If a text-only LLM rejects image input and cleanPrompt exists, proceed directly with cleanPrompt.
  let visionSummary: string | null = null;
  if (params.imageBuffer) {
    try {
      const visionText = await runLlmText({
        model: modelConfig.model,
        system: VISION_TO_CAD_SPEC_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: cleanPrompt
                  ? `User notes: "${cleanPrompt}". Extract a structured mm CAD specification.`
                  : "Extract a structured mm CAD specification from this image.",
              },
              {
                type: "image",
                image: params.imageBuffer,
                mediaType: params.imageMimeType ?? "image/jpeg",
              },
            ],
          },
        ],
        temperature,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(60_000),
      });
      visionSummary = stripThinkTags(visionText) || null;
    } catch (err: unknown) {
      if (isTimeoutError(err)) {
        if (!cleanPrompt) {
          throw new AppError(
            ERROR_CODES.AGENT_FAILED,
            `Analisis gambar oleh model LLM (${modelConfig.modelName}) melewati batas waktu. Coba gunakan gambar lebih kecil atau tambahkan deskripsi teks.`,
            504
          );
        }
      } else if (!cleanPrompt) {
        throw err;
      }
    }
  }

  const stage2Prompt = [
    "Buat skrip Sculta-Pipe yang detail, presisi, proporsional, dan siap cetak 3D untuk permintaan berikut:",
    cleanPrompt ? `Permintaan pelanggan: ${cleanPrompt}` : null,
    visionSummary
      ? `Spesifikasi CAD hasil analisis gambar:\n${visionSummary}`
      : null,
  ]
    .filter(Boolean)
    .join("\n\n");

  let lastCode = "";
  let lastError = "";
  const maxAttempts = 3;
  let bestCompiled: CompiledScultaResult | null = null;
  let bestCode = "";
  let attemptsUsed = 0;

  // Stage 2: Sculta-Pipe synthesis + compile self-repair loop (in-memory)
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    attemptsUsed = attempt;
    const repairHint = /self-intersecting|invariant/i.test(lastError)
      ? "\nHint: hapus bevel() dari revolve()/loft() atau perkecil lebar bevel/tebal shell; pastikan urutan titik profil revolve tidak saling berpotongan."
      : "";
    const messages =
      attempt === 1
        ? [{ role: "user" as const, content: stage2Prompt }]
        : [
            { role: "user" as const, content: stage2Prompt },
            { role: "assistant" as const, content: lastCode },
            {
              role: "user" as const,
              content: `Skrip Sculta-Pipe tersebut gagal dikompilasi dengan error:\n${lastError}${repairHint}\n\nPerbaiki kode Sculta-Pipe agar valid dan watertight (ingat: rot(rx, ry, rz), move(x, y, z), scale(sx, sy, sz) hanya menerima argumen posisional). Kembalikan HANYA kode Sculta-Pipe.`,
            },
          ];

    let resultText: string;
    try {
      resultText = await runLlmText({
        model: modelConfig.model,
        system: SCULTA_PIPE_SYSTEM_PROMPT,
        messages,
        temperature,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(AGENT_CONFIG.scultaTimeoutMs),
      });
    } catch (err: unknown) {
      if (isTimeoutError(err)) {
        throw new AppError(
          ERROR_CODES.AGENT_FAILED,
          `Permintaan ke model LLM (${modelConfig.modelName}) melewati batas waktu ${Math.round(AGENT_CONFIG.scultaTimeoutMs / 1000)} detik. Coba sederhanakan prompt atau gunakan model yang lebih cepat.`,
          504
        );
      }
      throw err;
    }

    lastCode = extractScultaCode(resultText);
    try {
      bestCompiled = await compileScultaPipe(lastCode);
      bestCode = lastCode;
      break;
    } catch (err: unknown) {
      lastError =
        err instanceof Error ? err.message : "Error kompilasi Sculta-Pipe.";
    }
  }

  if (!bestCompiled) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `AI gagal menghasilkan model Sculta yang valid setelah ${maxAttempts} percobaan. Error terakhir: ${lastError}`,
      400,
      { last_sculta_pipe: lastCode }
    );
  }

  // Stage 3: Quality Critique & Refinement (only when rescue or detail upgrade is needed)
  let refined = false;
  const needsQualityRescue =
    !bestCompiled.lint.clean ||
    bestCompiled.lint.disjointPairs > 0 ||
    !bestCompiled.geometryMetadata.is_watertight;
  const needsDetailUpgrade =
    bestCompiled.geometryMetadata.triangle_count < 250 &&
    Date.now() - generationStartedAt < 40_000;

  if (needsQualityRescue || needsDetailUpgrade) {
    try {
      const critiquePrompt = buildCritiquePromptText({
        cleanPrompt,
        visionSummary,
        code: bestCode,
        compiled: bestCompiled,
      });

      const supportsVisionCritique =
        (modelConfig.provider === "google" ||
          modelConfig.provider === "openai") &&
        Boolean(bestCompiled.previewPngBuffer);

      let critiqueResponseText: string | null = null;
      if (supportsVisionCritique && bestCompiled.previewPngBuffer) {
        try {
          critiqueResponseText = await runLlmText({
            model: modelConfig.model,
            system: SCULTA_CRITIQUE_PROMPT,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: critiquePrompt },
                  {
                    type: "image",
                    image: bestCompiled.previewPngBuffer,
                    mediaType: "image/png",
                  },
                ],
              },
            ],
            temperature,
            maxRetries: 0,
            abortSignal: AbortSignal.timeout(40_000),
          });
        } catch (visionErr: unknown) {
          if (isTimeoutError(visionErr)) {
            critiqueResponseText = null;
          }
        }
      }

      if (critiqueResponseText === null) {
        critiqueResponseText = await runLlmText({
          model: modelConfig.model,
          system: SCULTA_CRITIQUE_PROMPT,
          messages: [{ role: "user", content: critiquePrompt }],
          temperature,
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(40_000),
        });
      }

      const strippedCritique = stripThinkTags(critiqueResponseText);
      if (!/^approved\b/i.test(strippedCritique)) {
        let candidateCode = extractScultaCode(critiqueResponseText);
        if (candidateCode && candidateCode !== bestCode) {
          let candidateCompiled: CompiledScultaResult | null = null;
          try {
            candidateCompiled = await compileScultaPipe(candidateCode);
          } catch (compileErr: unknown) {
            const repairErrMsg =
              compileErr instanceof Error
                ? compileErr.message
                : "Error kompilasi Sculta-Pipe.";
            try {
              const repairedText = await runLlmText({
                model: modelConfig.model,
                system: SCULTA_PIPE_SYSTEM_PROMPT,
                messages: [
                  { role: "user", content: critiquePrompt },
                  { role: "assistant", content: candidateCode },
                  {
                    role: "user",
                    content: `Kode revisi tersebut gagal dikompilasi dengan error:\n${repairErrMsg}\n\nPerbaiki agar valid dan watertight. Kembalikan HANYA kode Sculta-Pipe.`,
                  },
                ],
                temperature,
                maxRetries: 0,
                abortSignal: AbortSignal.timeout(35_000),
              });
              candidateCode = extractScultaCode(repairedText);
              if (candidateCode && candidateCode !== bestCode) {
                candidateCompiled = await compileScultaPipe(candidateCode);
              }
            } catch {
              candidateCompiled = null;
            }
          }

          if (
            candidateCompiled &&
            isCandidateBetterOrEqual(candidateCompiled, bestCompiled)
          ) {
            bestCompiled = candidateCompiled;
            bestCode = candidateCode;
            refined = true;
          }
        }
      }
    } catch {
      // Critique step is best-effort; keep Stage 2 validated model
    }
  }

  const baseName = cleanPrompt
    ? cleanPrompt.split(/\s+/).slice(0, 4).join("_")
    : "model_dari_gambar";

  const saved = await saveCompiledScultaModel(bestCompiled, {
    scultaPipe: bestCode,
    originalName: baseName,
    referencePrompt: cleanPrompt || visionSummary,
    referenceImageUrl: params.referenceImageUrl ?? null,
    targetDimensions: params.targetDimensions,
    enableVoxelFallback: params.enableVoxelFallback,
  });

  return {
    ...saved,
    attempts: attemptsUsed,
    refined,
    model_name: modelConfig.modelName,
    vision_summary: visionSummary,
  };
}
