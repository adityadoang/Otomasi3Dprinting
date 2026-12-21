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
import {
  getBuildPlateMm,
  type PrintabilityReport,
  type TargetDimensionsInput,
} from "@/lib/geometry/postprocess-types";
import type { BoundingBoxMm, GeometryMetadata } from "@/lib/geometry/types";
import {
  newStoredName,
  readByStoragePath,
  saveFile,
} from "@/lib/storage";
import { type CompiledScultaResult, compileScultaPipe } from "./engine";
import { generateModelWithHfImageTo3d } from "./hf-image-to-3d";
import { generateConceptImageWithHf } from "./hf-text-to-image";
import {
  extractScultaCode,
  SCULTA_REVISION_SYSTEM_PROMPT,
} from "./prompt";

export type RevisionMode =
  | "instant_postprocess"
  | "sculta_patch"
  | "neural_regen";

export type RevisionHistoryItem = {
  version: number;
  instruction: string;
  mode?: RevisionMode;
};

export type ReviseModelParams = {
  baseFileId?: string | null;
  baseStlUrl: string;
  baseOriginalName?: string;
  baseScultaPipe?: string | null;
  basePrompt?: string | null;
  baseEngine: "sculta" | "neural";
  baseBoundingBoxMm?: BoundingBoxMm | null;
  basePrintability?: PrintabilityReport | null;
  revisionInstruction: string;
  currentVersion?: number;
  history?: RevisionHistoryItem[];
  targetDimensions?: TargetDimensionsInput;
  enableVoxelFallback?: boolean;
  llmOverride?: LlmOverride;
};

export type RevisedModelResult = {
  file_id: string;
  original_name: string;
  file_format: string;
  size_bytes: number;
  stl_url: string;
  glb_url: string | null;
  preview_image_url: string | null;
  reference_image_url: string | null;
  sculta_pipe: string;
  engine_label: string;
  attempts: number;
  version: number;
  parent_file_id: string | null;
  revision_instruction: string;
  revision_mode: RevisionMode;
  change_summary: string;
  geometry_metadata: GeometryMetadata & {
    version: number;
    parent_file_id: string | null;
    revision_instruction: string;
    revision_mode: RevisionMode;
  };
  printability: PrintabilityReport;
};

export type RevisionRouteDecision = {
  mode: RevisionMode;
  targetDimensions?: TargetDimensionsInput;
  enableVoxelFallback?: boolean;
  summary: string;
};

const STRUCTURAL_EDIT_RE =
  /\b(tambah|tambahkan|add|buat|ubah\s*teks|ganti\s*teks|tulisan|teks|text|lubang|hole|bevel|bulat|chamfer|fillet|dinding|wall|rusuk|rib|gusset|gagang|handle|topi|tutup|lid|cap|warna|color|motif|pose|hilangkan|hapus|remove|geser|pindah|move|potong|cut|ukir|engrave|alas|overhang|support|slot|ventilasi|boss|baut)\b/i;

const BUILD_PLATE_FIT_RE =
  /\b(muat\s*build\s*plate|fit\s*build\s*plate|kecilkan\s*agar\s*muat|sesuaikan\s*build\s*plate)\b/i;

const VOXEL_REPAIR_RE =
  /\b(voxel\s*remesh|remesh|auto[- ]?repair|perbaiki\s*mesh|tambal\s*lubang|repair\s*mesh)\b/i;

const EXPLICIT_BOX_RE =
  /(\d+(?:[.,]\d+)?)\s*(?:x|×)\s*(\d+(?:[.,]\d+)?)\s*(?:x|×)\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?/i;

const SINGLE_HEIGHT_RE =
  /\b(?:tinggi(?:nya)?|height)\s*(?:jadi|ke|menjadi|=)?\s*(\d+(?:[.,]\d+)?)\s*mm\b/i;

const SINGLE_WIDTH_RE =
  /\b(?:lebar(?:nya)?|width)\s*(?:jadi|ke|menjadi|=)?\s*(\d+(?:[.,]\d+)?)\s*mm\b/i;

const SINGLE_DEPTH_RE =
  /\b(?:kedalaman|panjang(?:nya)?|depth|length)\s*(?:jadi|ke|menjadi|=)?\s*(\d+(?:[.,]\d+)?)\s*mm\b/i;

const PERCENT_SCALE_RE =
  /\b(perbesar|besarkan|scale\s*up|perkecil|kecilkan|scale\s*down)\s*(?:sebesar\s*)?(\d+(?:[.,]\d+)?)\s*%/i;

function parseLocaleFloat(raw: string): number {
  return Number.parseFloat(raw.replace(",", "."));
}

function clampDim(mm: number): number {
  return Math.round(Math.min(500, Math.max(5, mm)) * 10) / 10;
}

function hasProvidedTargetDims(dims?: TargetDimensionsInput): boolean {
  return Boolean(dims && (dims.width_mm || dims.depth_mm || dims.height_mm));
}

export function classifyRevisionRoute(params: {
  instruction: string;
  hasScultaPipe: boolean;
  baseBoundingBoxMm?: BoundingBoxMm | null;
  targetDimensions?: TargetDimensionsInput;
  enableVoxelFallback?: boolean;
}): RevisionRouteDecision {
  const clean = params.instruction.trim();
  const hasExplicitDims = hasProvidedTargetDims(params.targetDimensions);
  const hasExplicitVoxel = params.enableVoxelFallback === true;
  const hasStructuralEdit = clean.length > 0 && STRUCTURAL_EDIT_RE.test(clean);

  // Path A: Instant post-processing (scaling / build-plate fit / voxel remesh) when no structural edit is requested
  if (!hasStructuralEdit) {
    let inferredDims: TargetDimensionsInput | undefined = hasExplicitDims
      ? { ...params.targetDimensions }
      : undefined;
    let inferredVoxel = hasExplicitVoxel;
    const summaryParts: string[] = [];

    if (BUILD_PLATE_FIT_RE.test(clean)) {
      const plate = getBuildPlateMm();
      inferredDims = {
        width_mm: Math.max(10, plate.x - 4),
        depth_mm: Math.max(10, plate.y - 4),
        height_mm: Math.max(10, plate.z - 4),
        proportional: true,
      };
      summaryParts.push(
        `Menyesuaikan skala proporsional agar muat di build plate ${plate.x}×${plate.y}×${plate.z} mm`
      );
    } else if (EXPLICIT_BOX_RE.test(clean)) {
      const m = clean.match(EXPLICIT_BOX_RE);
      if (m) {
        inferredDims = {
          width_mm: clampDim(parseLocaleFloat(m[1])),
          depth_mm: clampDim(parseLocaleFloat(m[2])),
          height_mm: clampDim(parseLocaleFloat(m[3])),
          proportional: false,
        };
        summaryParts.push(
          `Mengubah dimensi ke ${inferredDims.width_mm}×${inferredDims.depth_mm}×${inferredDims.height_mm} mm`
        );
      }
    } else {
      const hMatch = clean.match(SINGLE_HEIGHT_RE);
      const wMatch = clean.match(SINGLE_WIDTH_RE);
      const dMatch = clean.match(SINGLE_DEPTH_RE);
      if (hMatch || wMatch || dMatch) {
        inferredDims = {
          ...(wMatch ? { width_mm: clampDim(parseLocaleFloat(wMatch[1])) } : {}),
          ...(dMatch ? { depth_mm: clampDim(parseLocaleFloat(dMatch[1])) } : {}),
          ...(hMatch ? { height_mm: clampDim(parseLocaleFloat(hMatch[1])) } : {}),
          proportional: !(wMatch && dMatch && hMatch),
        };
        summaryParts.push("Menyesuaikan dimensi target model");
      } else {
        const pctMatch = clean.match(PERCENT_SCALE_RE);
        if (pctMatch) {
          const isShrink = /perkecil|kecilkan|scale\s*down/i.test(pctMatch[1]);
          const pct = parseLocaleFloat(pctMatch[2]);
          if (Number.isFinite(pct) && pct > 0 && pct < 1000) {
            const factor = isShrink ? Math.max(0.1, 1 - pct / 100) : 1 + pct / 100;
            const baseZ =
              params.baseBoundingBoxMm && params.baseBoundingBoxMm.z > 0
                ? params.baseBoundingBoxMm.z
                : 80;
            inferredDims = {
              height_mm: clampDim(baseZ * factor),
              proportional: true,
            };
            summaryParts.push(
              `${isShrink ? "Memperkecil" : "Memperbesar"} model ${pct}% secara proporsional`
            );
          }
        }
      }
    }

    if (VOXEL_REPAIR_RE.test(clean) || hasExplicitVoxel) {
      inferredVoxel = true;
      summaryParts.push("Menjalankan auto-repair & voxel remeshing");
    }

    if (inferredDims || inferredVoxel) {
      return {
        mode: "instant_postprocess",
        targetDimensions: inferredDims,
        enableVoxelFallback: inferredVoxel,
        summary: summaryParts.join(" + ") || "Post-processing geometri instan",
      };
    }
  }

  // Path B: Surgical Sculta-Pipe CAD patch
  if (params.hasScultaPipe) {
    return {
      mode: "sculta_patch",
      targetDimensions: params.targetDimensions,
      enableVoxelFallback: params.enableVoxelFallback,
      summary: "Merevisi kode Sculta-Pipe secara terarah",
    };
  }

  // Path C: Concept-guided regeneration via Text-to-Image -> Hunyuan3D
  return {
    mode: "neural_regen",
    targetDimensions: params.targetDimensions,
    enableVoxelFallback: params.enableVoxelFallback,
    summary: "Merevisi konsep visual dan merekonstruksi ulang model 3D",
  };
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === "TimeoutError" ||
    err.name === "AbortError" ||
    msg.includes("timeout") ||
    msg.includes("aborted")
  );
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

async function runLlmTextWithRetry(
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
      "Model LLM mengembalikan respons kosong saat merevisi model.",
      502
    );
  }
  return result.text;
}

function makeVersionedFileName(baseName: string | undefined, version: number): string {
  const cleaned = (baseName ?? "model_3d")
    .toLowerCase()
    .replace(/\.stl$/i, "")
    .replace(/_v\d+$/i, "")
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 42);
  return `${cleaned || "model_3d"}_v${version}.stl`;
}

async function persistModelFileRow(params: {
  originalName: string;
  stlUrl: string;
  fileFormat: string;
  sizeBytes: number;
  metadata: Record<string, unknown>;
}): Promise<{ id: string; original_name: string; file_format: string; size_bytes: number }> {
  try {
    return await db.modelFile.create({
      data: {
        original_name: params.originalName,
        storage_path: params.stlUrl,
        file_format: params.fileFormat,
        size_bytes: params.sizeBytes,
        geometry_metadata: params.metadata as unknown as Prisma.InputJsonValue,
      },
    });
  } catch (err: unknown) {
    if (process.env.NODE_ENV !== "development") {
      throw err;
    }
    return {
      id: crypto.randomUUID(),
      original_name: params.originalName,
      file_format: params.fileFormat,
      size_bytes: params.sizeBytes,
    };
  }
}

export async function reviseModel(
  params: ReviseModelParams
): Promise<RevisedModelResult> {
  const instruction = params.revisionInstruction.trim();
  const baseScultaPipe = params.baseScultaPipe?.trim() || "";
  const nextVersion = Math.max(2, (params.currentVersion ?? 1) + 1);
  const parentFileId = params.baseFileId ?? null;
  const versionedName = makeVersionedFileName(params.baseOriginalName, nextVersion);

  const route = classifyRevisionRoute({
    instruction,
    hasScultaPipe: baseScultaPipe.length > 0,
    baseBoundingBoxMm: params.baseBoundingBoxMm,
    targetDimensions: params.targetDimensions,
    enableVoxelFallback: params.enableVoxelFallback,
  });

  // Path A: Instant post-processing (scaling / build-plate fit / voxel remesh)
  if (route.mode === "instant_postprocess") {
    const baseBuffer = await readByStoragePath(params.baseStlUrl);
    if (!baseBuffer) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        "File STL versi sebelumnya tidak ditemukan di penyimpanan.",
        404
      );
    }

    const postprocessed = await postprocessStlBuffer({
      stlBuffer: baseBuffer,
      targetDimensions: route.targetDimensions,
      enableVoxelFallback: route.enableVoxelFallback ?? false,
    });

    const stlUrl = await saveFile(
      newStoredName(".stl"),
      postprocessed.stlBuffer
    );

    const metadata = {
      ...postprocessed.geometryMetadata,
      source: params.baseEngine === "sculta" ? "sculta_ai" : "hunyuan3d_hf",
      sculta_pipe: baseScultaPipe || undefined,
      glb_url: null,
      version: nextVersion,
      parent_file_id: parentFileId,
      revision_instruction: instruction || route.summary,
      revision_mode: "instant_postprocess" as const,
    };

    const created = await persistModelFileRow({
      originalName: versionedName,
      stlUrl,
      fileFormat: postprocessed.geometryMetadata.format,
      sizeBytes: postprocessed.stlBuffer.byteLength,
      metadata,
    });

    return {
      file_id: created.id,
      original_name: created.original_name,
      file_format: created.file_format,
      size_bytes: created.size_bytes,
      stl_url: stlUrl,
      glb_url: null,
      preview_image_url: null,
      reference_image_url: null,
      sculta_pipe: baseScultaPipe,
      engine_label: "Post-Process Instan (trimesh)",
      attempts: 1,
      version: nextVersion,
      parent_file_id: parentFileId,
      revision_instruction: instruction || route.summary,
      revision_mode: "instant_postprocess",
      change_summary: route.summary,
      geometry_metadata: metadata,
      printability: postprocessed.printability,
    };
  }

  // Path B: Surgical Sculta-Pipe CAD patch
  if (route.mode === "sculta_patch") {
    const modelConfig = resolveModel(params.llmOverride);
    const temperature = resolveTemperature(modelConfig.modelName);
    const recentHistory = (params.history ?? []).slice(-5);

    const revisionPrompt = [
      params.basePrompt?.trim()
        ? `Desain awal: ${params.basePrompt.trim()}`
        : null,
      params.baseBoundingBoxMm
        ? `Dimensi saat ini: ${params.baseBoundingBoxMm.x} x ${params.baseBoundingBoxMm.y} x ${params.baseBoundingBoxMm.z} mm`
        : null,
      params.basePrintability && params.basePrintability.warnings.length > 0
        ? `Catatan printability saat ini:\n- ${params.basePrintability.warnings.join("\n- ")}`
        : null,
      recentHistory.length > 0
        ? `Riwayat revisi sebelumnya:\n${recentHistory.map((h) => `- v${h.version}: ${h.instruction}`).join("\n")}`
        : null,
      `Kode Sculta-Pipe saat ini (v${nextVersion - 1}):\n\`\`\`sculta\n${baseScultaPipe}\n\`\`\``,
      `Instruksi revisi untuk v${nextVersion}: ${instruction}`,
      "Ubah HANYA bagian yang diminta dan kembalikan kode Sculta-Pipe lengkap yang valid dan watertight.",
    ]
      .filter(Boolean)
      .join("\n\n");

    let lastCode = "";
    let lastError = "";
    let compiled: CompiledScultaResult | null = null;
    let attemptsUsed = 0;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      attemptsUsed = attempt;
      const repairHint = /self-intersecting|invariant/i.test(lastError)
        ? "\nHint: hapus bevel() dari revolve()/loft() atau perkecil lebar bevel/tebal shell; pastikan urutan titik profil revolve tidak saling berpotongan."
        : "";
      const messages =
        attempt === 1
          ? [{ role: "user" as const, content: revisionPrompt }]
          : [
              { role: "user" as const, content: revisionPrompt },
              { role: "assistant" as const, content: lastCode },
              {
                role: "user" as const,
                content: `Kode revisi tersebut gagal dikompilasi dengan error:\n${lastError}${repairHint}\n\nPerbaiki agar valid dan watertight (ingat argumen posisional untuk rot/move/scale). Kembalikan HANYA kode Sculta-Pipe.`,
              },
            ];

      let rawText: string;
      try {
        rawText = await runLlmTextWithRetry({
          model: modelConfig.model,
          system: SCULTA_REVISION_SYSTEM_PROMPT,
          messages,
          temperature,
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(AGENT_CONFIG.scultaTimeoutMs),
        });
      } catch (err: unknown) {
        if (isTimeoutError(err)) {
          throw new AppError(
            ERROR_CODES.AGENT_FAILED,
            `Revisi Sculta oleh model LLM (${modelConfig.modelName}) melewati batas waktu ${Math.round(AGENT_CONFIG.scultaTimeoutMs / 1000)} detik.`,
            504
          );
        }
        throw err;
      }

      lastCode = extractScultaCode(rawText);
      try {
        compiled = await compileScultaPipe(lastCode);
        break;
      } catch (err: unknown) {
        lastError =
          err instanceof Error ? err.message : "Error kompilasi Sculta-Pipe.";
      }
    }

    if (!compiled) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        `AI gagal menyusun revisi Sculta yang valid setelah ${maxAttempts} percobaan. Error terakhir: ${lastError}`,
        400,
        { last_sculta_pipe: lastCode }
      );
    }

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

    const metadata = {
      ...postprocessed.geometryMetadata,
      source: "sculta_ai",
      sculta_pipe: lastCode.trim(),
      glb_url: glbUrl,
      preview_image_url: previewImageUrl,
      part_names: compiled.partNames,
      reference_prompt: params.basePrompt ?? null,
      version: nextVersion,
      parent_file_id: parentFileId,
      revision_instruction: instruction,
      revision_mode: "sculta_patch" as const,
    };

    const created = await persistModelFileRow({
      originalName: versionedName,
      stlUrl,
      fileFormat: postprocessed.geometryMetadata.format,
      sizeBytes: postprocessed.stlBuffer.byteLength,
      metadata,
    });

    return {
      file_id: created.id,
      original_name: created.original_name,
      file_format: created.file_format,
      size_bytes: created.size_bytes,
      stl_url: stlUrl,
      glb_url: glbUrl,
      preview_image_url: previewImageUrl,
      reference_image_url: null,
      sculta_pipe: lastCode.trim(),
      engine_label: "Sculta CAD (Revisi)",
      attempts: attemptsUsed,
      version: nextVersion,
      parent_file_id: parentFileId,
      revision_instruction: instruction,
      revision_mode: "sculta_patch",
      change_summary: `Revisi kode Sculta v${nextVersion}: ${instruction}`,
      geometry_metadata: metadata,
      printability: postprocessed.printability,
    };
  }

  // Path C: Concept-guided regeneration via FLUX/SDXL -> Hunyuan3D
  const combinedPrompt = [
    params.basePrompt?.trim()
      ? params.basePrompt.trim()
      : "3D printable solid model",
    `Revision requested (keep the same subject identity and apply this change clearly): ${instruction}`,
  ].join(". ");

  const concept = await generateConceptImageWithHf({
    prompt: combinedPrompt,
    llmOverride: params.llmOverride,
  });
  const referenceImageUrl = await saveFile(
    newStoredName(concept.imageExt, "-concept"),
    concept.imageBuffer
  );

  const targetHeightMm =
    params.targetDimensions?.height_mm ??
    (params.baseBoundingBoxMm && params.baseBoundingBoxMm.z >= 15
      ? Math.min(250, params.baseBoundingBoxMm.z)
      : 80);

  const neuralResult = await generateModelWithHfImageTo3d({
    imageBuffer: concept.imageBuffer,
    imageMimeType: concept.imageMimeType,
    prompt: combinedPrompt,
    referenceImageUrl,
    targetHeightMm,
    targetDimensions: params.targetDimensions,
    enableVoxelFallback: params.enableVoxelFallback ?? true,
    engineLabelPrefix: `${concept.providerLabel} (Revisi) → `,
  });

  const metadata = {
    ...neuralResult.geometry_metadata,
    version: nextVersion,
    parent_file_id: parentFileId,
    revision_instruction: instruction,
    revision_mode: "neural_regen" as const,
  };

  return {
    file_id: neuralResult.file_id,
    original_name: versionedName,
    file_format: neuralResult.file_format,
    size_bytes: neuralResult.size_bytes,
    stl_url: neuralResult.stl_url,
    glb_url: neuralResult.glb_url,
    preview_image_url: neuralResult.preview_image_url,
    reference_image_url: neuralResult.reference_image_url,
    sculta_pipe: "",
    engine_label: neuralResult.engine_label,
    attempts: neuralResult.attempts,
    version: nextVersion,
    parent_file_id: parentFileId,
    revision_instruction: instruction,
    revision_mode: "neural_regen",
    change_summary: `Revisi konsep visual & rekonstruksi ulang 3D v${nextVersion}`,
    geometry_metadata: metadata,
    printability: neuralResult.printability,
  };
}
