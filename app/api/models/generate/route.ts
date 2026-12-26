import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { llmOverrideSchema, type LlmOverride } from "@/lib/agent/llm-override";
import { readForm } from "@/lib/api/body";
import { requireUser } from "@/lib/auth/current-user";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { claimModelFile } from "@/lib/files/access";
import type { TargetDimensionsInput } from "@/lib/geometry/postprocess-types";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  compileAndSaveScultaModel,
  generateModelFromReference,
} from "@/lib/sculta/generate-model";
import { generateModelWithHfImageTo3d } from "@/lib/sculta/hf-image-to-3d";
import {
  generateConceptImageWithHf,
  shouldPreferNeural3dForPrompt,
} from "@/lib/sculta/hf-text-to-image";
import { newStoredName, saveFile } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_PROMPT_CHARS = 2000;
const MAX_SCULTA_PIPE_CHARS = 50_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = new Map<string, string>([
  ["image/png", ".png"],
  ["image/jpeg", ".jpg"],
  ["image/jpg", ".jpg"],
  ["image/webp", ".webp"],
]);

type EngineMode = "auto" | "neural" | "sculta";

function resolveImageExt(file: File): string | null {
  const byMime = ALLOWED_IMAGE_MIME.get(file.type.toLowerCase());
  if (byMime) {
    return byMime;
  }
  const ext = path.extname(file.name).toLowerCase();
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".webp") {
    return ext === ".jpeg" ? ".jpg" : ext;
  }
  return null;
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser();
    const rateCheck = checkRateLimit(`model:${user.id}`);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: `Terlalu banyak permintaan pembuatan model. Coba lagi dalam ${rateCheck.retryAfterSeconds} detik.`,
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

    const formData = await readForm(request);
    const promptEntry = formData.get("prompt");
    const scultaEntry = formData.get("sculta_pipe");
    const imageEntry = formData.get("image");
    const llmConfigEntry = formData.get("llm_config");
    const engineEntry = formData.get("engine");
    const heightEntry = formData.get("target_height_mm");
    const widthMmEntry = formData.get("width_mm");
    const depthMmEntry = formData.get("depth_mm");
    const heightMmEntry = formData.get("height_mm");
    const proportionalEntry = formData.get("proportional");
    const voxelFallbackEntry = formData.get("voxel_fallback");

    const prompt = typeof promptEntry === "string" ? promptEntry.trim() : "";
    const scultaPipe =
      typeof scultaEntry === "string" ? scultaEntry.trim() : "";
    if (
      prompt.length > MAX_PROMPT_CHARS ||
      scultaPipe.length > MAX_SCULTA_PIPE_CHARS
    ) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        `Deskripsi model paling panjang ${MAX_PROMPT_CHARS} karakter.`,
        400
      );
    }
    const engineMode: EngineMode =
      engineEntry === "neural" || engineEntry === "sculta"
        ? engineEntry
        : "auto";
    const parsedHeight =
      typeof heightEntry === "string" ? Number.parseFloat(heightEntry) : 80;
    const targetHeightMm =
      Number.isFinite(parsedHeight) && parsedHeight >= 15 && parsedHeight <= 250
        ? parsedHeight
        : 80;

    const parseOptionalDim = (entry: FormDataEntryValue | null): number | undefined => {
      if (typeof entry !== "string" || entry.trim().length === 0) return undefined;
      const val = Number.parseFloat(entry);
      return Number.isFinite(val) && val >= 5 && val <= 500 ? val : undefined;
    };

    const widthMm = parseOptionalDim(widthMmEntry);
    const depthMm = parseOptionalDim(depthMmEntry);
    const explicitHeightMm = parseOptionalDim(heightMmEntry);
    const proportional =
      typeof proportionalEntry === "string"
        ? proportionalEntry.toLowerCase() !== "false"
        : true;
    const enableVoxelFallback =
      typeof voxelFallbackEntry === "string"
        ? voxelFallbackEntry.toLowerCase() === "true"
        : false;

    const targetDimensions: TargetDimensionsInput | undefined =
      widthMm !== undefined ||
      depthMm !== undefined ||
      explicitHeightMm !== undefined
        ? {
            width_mm: widthMm,
            depth_mm: depthMm,
            height_mm: explicitHeightMm,
            proportional,
          }
        : undefined;

    let llmOverride: LlmOverride | undefined;
    // Base URL pada llm_config diakses server, jadi hanya penjual yang boleh mengisinya.
    if (
      user.role === "SELLER" &&
      typeof llmConfigEntry === "string" &&
      llmConfigEntry.trim().length > 0
    ) {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(llmConfigEntry);
      } catch {
        return NextResponse.json(
          {
            error: {
              code: ERROR_CODES.VALIDATION_ERROR,
              message: "Format llm_config tidak valid.",
            },
          },
          { status: 400 }
        );
      }
      const parsedLlm = llmOverrideSchema.safeParse(parsedJson);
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

    let imageBuffer: Buffer | undefined;
    let imageMimeType: string | undefined;
    let referenceImageUrl: string | null = null;

    if (imageEntry instanceof File && imageEntry.size > 0) {
      if (imageEntry.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          {
            error: {
              code: ERROR_CODES.UNSUPPORTED_FORMAT,
              message: "Ukuran gambar referensi maksimal 10 MB.",
            },
          },
          { status: 400 }
        );
      }

      const ext = resolveImageExt(imageEntry);
      if (!ext) {
        return NextResponse.json(
          {
            error: {
              code: ERROR_CODES.UNSUPPORTED_FORMAT,
              message:
                "Format gambar referensi tidak didukung. Gunakan PNG, JPG, atau WEBP.",
            },
          },
          { status: 400 }
        );
      }

      const arrayBuffer = await imageEntry.arrayBuffer();
      imageBuffer = Buffer.from(arrayBuffer);
      imageMimeType =
        imageEntry.type && imageEntry.type.startsWith("image/")
          ? imageEntry.type
          : ext === ".png"
            ? "image/png"
            : ext === ".webp"
              ? "image/webp"
              : "image/jpeg";

      referenceImageUrl = await saveFile(
        newStoredName(ext, "-ref"),
        imageBuffer
      );
    }

    if (scultaPipe.length > 0) {
      const saved = await compileAndSaveScultaModel({
        scultaPipe,
        originalName: prompt
          ? prompt.split(/\s+/).slice(0, 4).join("_")
          : "model_sculta",
        referencePrompt: prompt || null,
        referenceImageUrl,
        targetDimensions,
        enableVoxelFallback,
      });
      await claimModelFile(saved.file_id, user.id);

      return NextResponse.json(
        {
          ...saved,
          engine_label: "Sculta CAD (Manual)",
          attempts: 1,
        },
        { status: 201 }
      );
    }

    if (!prompt && !imageBuffer) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message:
              "Isi deskripsi teks 3D atau unggah gambar referensi untuk membuat model.",
          },
        },
        { status: 400 }
      );
    }

    let fallbackNotice: string | null = null;
    if (imageBuffer && (engineMode === "neural" || engineMode === "auto")) {
      try {
        const neuralResult = await generateModelWithHfImageTo3d({
          imageBuffer,
          imageMimeType: imageMimeType ?? "image/jpeg",
          prompt: prompt || undefined,
          referenceImageUrl,
          targetHeightMm: explicitHeightMm ?? targetHeightMm,
          targetDimensions,
          enableVoxelFallback,
        });
        await claimModelFile(neuralResult.file_id, user.id);
        return NextResponse.json(neuralResult, { status: 201 });
      } catch (neuralErr: unknown) {
        if (engineMode === "neural") {
          throw neuralErr;
        }
        const reason =
          neuralErr instanceof Error
            ? neuralErr.message
            : "Layanan Image-to-3D sedang sibuk.";
        fallbackNotice = `Engine foto-ke-3D Hunyuan3D tidak tersedia saat ini, otomatis beralih ke Sculta CAD. (${reason})`;
      }
    } else if (
      !imageBuffer &&
      prompt &&
      (engineMode === "neural" ||
        (engineMode === "auto" && shouldPreferNeural3dForPrompt(prompt)))
    ) {
      try {
        const concept = await generateConceptImageWithHf({
          prompt,
          llmOverride,
        });
        referenceImageUrl = await saveFile(
          newStoredName(concept.imageExt, "-concept"),
          concept.imageBuffer
        );
        imageBuffer = concept.imageBuffer;
        imageMimeType = concept.imageMimeType;

        const neuralResult = await generateModelWithHfImageTo3d({
          imageBuffer: concept.imageBuffer,
          imageMimeType: concept.imageMimeType,
          prompt,
          referenceImageUrl,
          targetHeightMm: explicitHeightMm ?? targetHeightMm,
          targetDimensions,
          enableVoxelFallback,
          engineLabelPrefix: `${concept.providerLabel} → `,
        });
        await claimModelFile(neuralResult.file_id, user.id);
        return NextResponse.json(neuralResult, { status: 201 });
      } catch (neuralErr: unknown) {
        if (engineMode === "neural") {
          throw neuralErr;
        }
        const reason =
          neuralErr instanceof Error
            ? neuralErr.message
            : "Layanan Text-to-Image / Hunyuan3D sedang sibuk.";
        fallbackNotice = `Pipeline AI artistik (Text-to-Image → Hunyuan3D) tidak tersedia saat ini, otomatis beralih ke Sculta CAD. (${reason})`;
      }
    }

    const generated = await generateModelFromReference({
      prompt: prompt || undefined,
      imageBuffer,
      imageMimeType,
      referenceImageUrl,
      llmOverride,
      targetDimensions,
      enableVoxelFallback,
    });
    await claimModelFile(generated.file_id, user.id);

    return NextResponse.json(
      {
        ...generated,
        engine_label: generated.refined ? "Sculta CAD (Refined)" : "Sculta CAD",
        fallback_notice: fallbackNotice,
      },
      { status: 201 }
    );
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
    console.error("[POST /api/models/generate]", {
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
