import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { llmOverrideSchema, type LlmOverride } from "@/lib/agent/llm-override";
import { requireUser } from "@/lib/auth/current-user";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  compileAndSaveScultaModel,
  generateModelFromReference,
} from "@/lib/sculta/generate-model";
import { generateModelWithHfImageTo3d } from "@/lib/sculta/hf-image-to-3d";
import { newStoredName, saveFile } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 300;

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

    const formData = await request.formData();
    const promptEntry = formData.get("prompt");
    const scultaEntry = formData.get("sculta_pipe");
    const imageEntry = formData.get("image");
    const llmConfigEntry = formData.get("llm_config");
    const engineEntry = formData.get("engine");
    const heightEntry = formData.get("target_height_mm");

    const prompt = typeof promptEntry === "string" ? promptEntry.trim() : "";
    const scultaPipe =
      typeof scultaEntry === "string" ? scultaEntry.trim() : "";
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
      });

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

    if (engineMode === "neural" && !imageBuffer) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message:
              "Mode Hunyuan3D Neural memerlukan gambar referensi (.png/.jpg/.webp). Untuk input teks saja, pilih Otomatis atau Sculta CAD.",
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
          targetHeightMm,
        });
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
    }

    const generated = await generateModelFromReference({
      prompt: prompt || undefined,
      imageBuffer,
      imageMimeType,
      referenceImageUrl,
      llmOverride,
    });

    return NextResponse.json(
      {
        ...generated,
        engine_label: "Sculta CAD",
        fallback_notice: fallbackNotice,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
