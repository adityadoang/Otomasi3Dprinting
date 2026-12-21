import crypto from "node:crypto";
import { Client } from "@gradio/client";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { convertGlbToStl } from "@/lib/geometry/glb-to-stl";
import { postprocessStlBuffer } from "@/lib/geometry/mesh-postprocessor";
import type {
  PrintabilityReport,
  TargetDimensionsInput,
} from "@/lib/geometry/postprocess-types";
import type { GeometryMetadata } from "@/lib/geometry/types";
import { newStoredName, saveFile } from "@/lib/storage";

export type NeuralGeneratedMetadata = GeometryMetadata & {
  source: "hunyuan3d_hf" | "triposg_hf";
  engine_label: string;
  glb_url: string;
  preview_image_url: null;
  reference_prompt?: string | null;
  reference_image_url?: string | null;
  target_height_mm: number;
};

export type SavedNeuralModel = {
  file_id: string;
  original_name: string;
  file_format: string;
  size_bytes: number;
  stl_url: string;
  glb_url: string;
  preview_image_url: null;
  reference_image_url: string | null;
  sculta_pipe: string;
  engine_label: string;
  model_name: string;
  attempts: number;
  geometry_metadata: NeuralGeneratedMetadata;
  printability: PrintabilityReport;
};

type GradioFileLike = {
  url?: string;
  path?: string;
  value?: {
    url?: string;
    path?: string;
  };
};

function sanitizeFileBase(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/\.stl$/i, "")
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned.slice(0, 48) || "model_3d_foto";
}

function extractFileUrl(item: unknown, spaceHost: string): string | null {
  if (!item || typeof item !== "object") {
    return null;
  }
  const obj = item as GradioFileLike;
  const directUrl = obj.url ?? obj.value?.url;
  if (typeof directUrl === "string" && directUrl.startsWith("http")) {
    return directUrl;
  }
  const relPath = obj.path ?? obj.value?.path;
  if (typeof relPath === "string" && relPath.length > 0) {
    if (relPath.startsWith("http")) return relPath;
    const cleanHost = spaceHost.replace(/\/+$/, "");
    return `${cleanHost}/gradio_api/file=${relPath.replace(/^\/+/, "")}`;
  }
  return null;
}

function pickGlbUrlFromArray(data: unknown, spaceHost: string): string | null {
  if (!Array.isArray(data)) {
    return null;
  }
  const urls: string[] = [];
  for (const item of data) {
    const url = extractFileUrl(item, spaceHost);
    if (url) {
      urls.push(url);
    }
  }
  // Prefer textured GLB (index 1 in Hunyuan /generation_all) if multiple .glb files exist
  const glbUrls = urls.filter((u) => /\.glb(\?|$)/i.test(u));
  if (glbUrls.length >= 2) {
    return glbUrls[1];
  }
  if (glbUrls.length === 1) {
    return glbUrls[0];
  }
  return urls[1] ?? urls[0] ?? null;
}

function normalizeHfToken(rawToken?: string): `hf_${string}` | undefined {
  const candidate = rawToken?.trim() || process.env.HF_TOKEN?.trim() || "";
  if (candidate.startsWith("hf_") && candidate.length > 6) {
    return candidate as `hf_${string}`;
  }
  return undefined;
}

async function downloadBinary(
  url: string,
  hfToken?: `hf_${string}`
): Promise<Buffer> {
  const res = await fetch(url, {
    headers: hfToken ? { Authorization: `Bearer ${hfToken}` } : undefined,
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    throw new Error(`Gagal mengunduh file GLB (${res.status}).`);
  }
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(new Error(`${label} melewati batas waktu ${Math.round(timeoutMs / 1000)} detik.`));
      }, timeoutMs);
    }),
  ]);
}

async function tryHunyuanSpace(params: {
  spaceId: "tencent/Hunyuan3D-2.1" | "tencent/Hunyuan3D-2";
  spaceHost: string;
  imageFile: File;
  hfToken?: `hf_${string}`;
}): Promise<Buffer> {
  const client = await Client.connect(
    params.spaceId,
    params.hfToken ? { token: params.hfToken } : undefined
  );
  try {
    const basePayload = {
      image: params.imageFile,
      steps: 25,
      guidance_scale: 5.5,
      octree_resolution: 192,
      check_box_rembg: true,
      num_chunks: 8000,
      randomize_seed: true,
    };

    try {
      const result = await client.predict("/generation_all", basePayload);
      const glbUrl = pickGlbUrlFromArray(result.data, params.spaceHost);
      if (glbUrl) {
        return await downloadBinary(glbUrl, params.hfToken);
      }
    } catch {
      // Fallback to shape-only generation if texture pass hits GPU time limit
    }

    const shapeResult = await client.predict("/shape_generation", basePayload);
    const shapeUrl = pickGlbUrlFromArray(shapeResult.data, params.spaceHost);
    if (!shapeUrl) {
      throw new Error(`${params.spaceId} tidak mengembalikan URL file GLB.`);
    }
    return await downloadBinary(shapeUrl, params.hfToken);
  } finally {
    client.close();
  }
}

async function tryTripoSgSpace(params: {
  imageFile: File;
  hfToken?: `hf_${string}`;
}): Promise<Buffer> {
  const spaceHost = "https://vast-ai-triposg.hf.space";
  const client = await Client.connect(
    "VAST-AI/TripoSG",
    params.hfToken ? { token: params.hfToken } : undefined
  );
  try {
    let imageInput: unknown = params.imageFile;
    try {
      const segResult = await client.predict("/run_segmentation", {
        image: params.imageFile,
      });
      if (Array.isArray(segResult.data) && segResult.data[0]) {
        imageInput = segResult.data[0];
      }
    } catch {
      imageInput = params.imageFile;
    }

    const genResult = await client.predict("/image_to_3d", {
      image: imageInput,
      seed: 0,
      num_inference_steps: 35,
      guidance_scale: 7,
      simplify: true,
      target_face_num: 40000,
    });

    const glbUrl = pickGlbUrlFromArray(genResult.data, spaceHost);
    if (!glbUrl) {
      throw new Error("VAST-AI/TripoSG tidak mengembalikan file GLB.");
    }
    return await downloadBinary(glbUrl, params.hfToken);
  } finally {
    client.close();
  }
}

export async function generateModelWithHfImageTo3d(params: {
  imageBuffer: Buffer;
  imageMimeType: string;
  prompt?: string;
  referenceImageUrl?: string | null;
  targetHeightMm?: number;
  targetDimensions?: TargetDimensionsInput;
  enableVoxelFallback?: boolean;
  hfToken?: string;
  engineLabelPrefix?: string;
}): Promise<SavedNeuralModel> {
  const hfToken = normalizeHfToken(params.hfToken);
  const targetHeightMm = Math.min(
    250,
    Math.max(15, params.targetHeightMm ?? 80)
  );
  const ext = params.imageMimeType.includes("png")
    ? "png"
    : params.imageMimeType.includes("webp")
      ? "webp"
      : "jpg";
  const imageFile = new File(
    [Uint8Array.from(params.imageBuffer)],
    `reference.${ext}`,
    { type: params.imageMimeType }
  );

  const errors: string[] = [];
  let glbBuffer: Buffer | null = null;
  let source: NeuralGeneratedMetadata["source"] = "hunyuan3d_hf";
  let engineLabel = "Hunyuan3D-2.1 (Hugging Face)";
  let modelName = "tencent/Hunyuan3D-2.1";
  let attempts = 0;

  try {
    attempts += 1;
    glbBuffer = await withTimeout(
      tryHunyuanSpace({
        spaceId: "tencent/Hunyuan3D-2.1",
        spaceHost: "https://tencent-hunyuan3d-2-1.hf.space",
        imageFile,
        hfToken,
      }),
      75_000,
      "Hunyuan3D-2.1"
    );
  } catch (err: unknown) {
    errors.push(
      `Hunyuan3D-2.1: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!glbBuffer) {
    try {
      attempts += 1;
      glbBuffer = await withTimeout(
        tryHunyuanSpace({
          spaceId: "tencent/Hunyuan3D-2",
          spaceHost: "https://tencent-hunyuan3d-2.hf.space",
          imageFile,
          hfToken,
        }),
        75_000,
        "Hunyuan3D-2"
      );
      source = "hunyuan3d_hf";
      engineLabel = "Hunyuan3D-2 (Hugging Face)";
      modelName = "tencent/Hunyuan3D-2";
    } catch (err: unknown) {
      errors.push(
        `Hunyuan3D-2: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  if (!glbBuffer) {
    try {
      attempts += 1;
      glbBuffer = await withTimeout(
        tryTripoSgSpace({ imageFile, hfToken }),
        75_000,
        "TripoSG"
      );
      source = "triposg_hf";
      engineLabel = "TripoSG (Hugging Face)";
      modelName = "VAST-AI/TripoSG";
    } catch (err: unknown) {
      errors.push(
        `TripoSG: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  if (!glbBuffer) {
    const quotaHint = hfToken
      ? "Server ZeroGPU Hugging Face sedang sibuk atau mengalami antrean."
      : "Tambahkan HF_TOKEN gratis dari huggingface.co/settings/tokens ke .env agar mendapat kuota ZeroGPU lebih besar.";
    throw new AppError(
      ERROR_CODES.AGENT_FAILED,
      `Engine Image-to-3D gratis belum berhasil memproses gambar saat ini. ${quotaHint} Detail: ${errors.join(" | ")}`,
      503
    );
  }

  const converted = convertGlbToStl(glbBuffer, targetHeightMm);
  const effectiveDims: TargetDimensionsInput =
    params.targetDimensions &&
    (params.targetDimensions.width_mm ||
      params.targetDimensions.depth_mm ||
      params.targetDimensions.height_mm)
      ? params.targetDimensions
      : { height_mm: targetHeightMm, proportional: true };

  const postprocessed = await postprocessStlBuffer({
    stlBuffer: converted.stlBuffer,
    targetDimensions: effectiveDims,
    enableVoxelFallback: params.enableVoxelFallback ?? true,
  });

  const [glbUrl, stlUrl] = await Promise.all([
    saveFile(newStoredName(".glb"), glbBuffer),
    saveFile(newStoredName(".stl"), postprocessed.stlBuffer),
  ]);
  const baseName = params.prompt?.trim()
    ? params.prompt.trim().split(/\s+/).slice(0, 4).join("_")
    : "model_3d_foto";
  const safeName = `${sanitizeFileBase(baseName)}.stl`;

  const finalEngineLabel = params.engineLabelPrefix
    ? `${params.engineLabelPrefix}${engineLabel}`
    : engineLabel;

  const metadata: NeuralGeneratedMetadata = {
    ...postprocessed.geometryMetadata,
    source,
    engine_label: finalEngineLabel,
    glb_url: glbUrl,
    preview_image_url: null,
    reference_prompt: params.prompt?.trim() || null,
    reference_image_url: params.referenceImageUrl ?? null,
    target_height_mm:
      postprocessed.geometryMetadata.bounding_box_mm.z || targetHeightMm,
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
    preview_image_url: null,
    reference_image_url: params.referenceImageUrl ?? null,
    sculta_pipe: "",
    engine_label: finalEngineLabel,
    model_name: modelName,
    attempts,
    geometry_metadata: metadata,
    printability: postprocessed.printability,
  };
}
