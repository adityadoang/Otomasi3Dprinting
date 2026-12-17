import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { streamText } from "ai";
import { AGENT_CONFIG, resolveModel } from "@/lib/agent/config";
import type { LlmOverride } from "@/lib/agent/llm-override";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import type { GeometryMetadata } from "@/lib/geometry/types";
import { compileScultaPipe } from "./engine";
import {
  extractScultaCode,
  SCULTA_PIPE_SYSTEM_PROMPT,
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

export async function compileAndSaveScultaModel(params: {
  scultaPipe: string;
  originalName: string;
  referencePrompt?: string | null;
  referenceImageUrl?: string | null;
}): Promise<SavedScultaModel> {
  const compiled = await compileScultaPipe(params.scultaPipe);
  const id = crypto.randomUUID();
  const stlFilename = `${id}.stl`;
  const glbFilename = `${id}.glb`;
  const previewFilename = `${id}-preview.png`;

  const uploadsDir = path.resolve(process.cwd(), "public", "uploads");
  await fs.mkdir(uploadsDir, { recursive: true });

  await fs.writeFile(path.join(uploadsDir, stlFilename), compiled.stlBuffer);

  let glbUrl: string | null = null;
  if (compiled.glbBuffer) {
    await fs.writeFile(path.join(uploadsDir, glbFilename), compiled.glbBuffer);
    glbUrl = `/uploads/${glbFilename}`;
  }

  let previewImageUrl: string | null = null;
  if (compiled.previewPngBuffer) {
    await fs.writeFile(
      path.join(uploadsDir, previewFilename),
      compiled.previewPngBuffer
    );
    previewImageUrl = `/uploads/${previewFilename}`;
  }

  const safeName = `${sanitizeFileBase(params.originalName)}.stl`;
  const stlUrl = `/uploads/${stlFilename}`;

  const metadata: ScultaGeneratedMetadata = {
    ...compiled.geometryMetadata,
    source: "sculta_ai",
    sculta_pipe: params.scultaPipe.trim(),
    glb_url: glbUrl,
    preview_image_url: previewImageUrl,
    reference_prompt: params.referencePrompt ?? null,
    reference_image_url: params.referenceImageUrl ?? null,
    part_names: compiled.partNames,
  };

  const created = await db.modelFile.create({
    data: {
      original_name: safeName,
      storage_path: stlUrl,
      file_format: compiled.geometryMetadata.format,
      size_bytes: compiled.stlBuffer.byteLength,
      geometry_metadata: metadata as unknown as Prisma.InputJsonValue,
    },
  });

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
  };
}

async function runLlmStream(
  options: Parameters<typeof streamText>[0]
): Promise<string> {
  const result = streamText(options);
  let assembled = "";
  for await (const chunk of result.textStream) {
    assembled += chunk;
  }
  return assembled;
}

export async function generateModelFromReference(params: {
  prompt?: string;
  imageBuffer?: Buffer;
  imageMimeType?: string;
  referenceImageUrl?: string | null;
  llmOverride?: LlmOverride;
}): Promise<
  SavedScultaModel & {
    attempts: number;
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

  const modelConfig = resolveModel(params.llmOverride);

  // Stage 1: When a reference image is provided, extract a compact geometric CAD spec first.
  // This avoids multimodal timeout bottlenecks when combined with a large CAD grammar prompt.
  let visionSummary: string | null = null;
  if (params.imageBuffer) {
    try {
      const visionText = await runLlmStream({
        model: modelConfig.model,
        system: VISION_TO_CAD_SPEC_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: cleanPrompt
                  ? `Catatan pengguna: "${cleanPrompt}". Ekstrak maksimal 4 bentuk geometris utama dalam mm.`
                  : "Ekstrak maksimal 4 bentuk geometris utama dalam mm dari gambar ini.",
              },
              {
                type: "image",
                image: params.imageBuffer,
                mimeType: params.imageMimeType ?? "image/jpeg",
              },
            ],
          },
        ],
        temperature: AGENT_CONFIG.temperature,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(60_000),
      });
      visionSummary = visionText.trim();
    } catch (err: unknown) {
      if (isTimeoutError(err)) {
        throw new AppError(
          ERROR_CODES.AGENT_FAILED,
          `Analisis gambar oleh model LLM (${modelConfig.modelName}) melewati batas waktu. Coba gunakan gambar lebih kecil atau tambahkan deskripsi teks.`,
          504
        );
      }
      throw err;
    }
  }

  const stage2Prompt = [
    "Buat skrip Sculta-Pipe RINGKAS (maksimal 25 baris) untuk model 3D print berikut:",
    cleanPrompt ? `Permintaan pelanggan: ${cleanPrompt}` : null,
    visionSummary ? `Spesifikasi geometris hasil analisis gambar:\n${visionSummary}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");

  let lastCode = "";
  let lastError = "";
  const maxAttempts = 3;

  // Stage 2: Text-only Sculta-Pipe synthesis + self-repair loop
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const messages =
      attempt === 1
        ? [{ role: "user" as const, content: stage2Prompt }]
        : [
            { role: "user" as const, content: stage2Prompt },
            { role: "assistant" as const, content: lastCode },
            {
              role: "user" as const,
              content: `Skrip Sculta-Pipe tersebut gagal dikompilasi dengan error:\n${lastError}\n\nPerbaiki kode Sculta-Pipe agar valid dan watertight (ingat: rot(rx, ry, rz) dan move(x, y, z) hanya menerima argumen posisional). Kembalikan HANYA kode Sculta-Pipe.`,
            },
          ];

    let resultText: string;
    try {
      resultText = await runLlmStream({
        model: modelConfig.model,
        system: SCULTA_PIPE_SYSTEM_PROMPT,
        messages,
        temperature: AGENT_CONFIG.temperature,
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
      const baseName = cleanPrompt
        ? cleanPrompt.split(/\s+/).slice(0, 4).join("_")
        : "model_dari_gambar";

      const saved = await compileAndSaveScultaModel({
        scultaPipe: lastCode,
        originalName: baseName,
        referencePrompt: cleanPrompt || visionSummary,
        referenceImageUrl: params.referenceImageUrl ?? null,
      });

      return {
        ...saved,
        attempts: attempt,
        model_name: modelConfig.modelName,
        vision_summary: visionSummary,
      };
    } catch (err: unknown) {
      lastError =
        err instanceof Error ? err.message : "Error kompilasi Sculta-Pipe.";
    }
  }

  throw new AppError(
    ERROR_CODES.VALIDATION_ERROR,
    `AI gagal menghasilkan model Sculta yang valid setelah ${maxAttempts} percobaan. Error terakhir: ${lastError}`,
    400,
    { last_sculta_pipe: lastCode }
  );
}
