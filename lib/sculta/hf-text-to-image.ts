import { Client } from "@gradio/client";
import { generateText } from "ai";
import { resolveModel, resolveTemperature } from "@/lib/agent/config";
import type { LlmOverride } from "@/lib/agent/llm-override";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { stripThinkTags } from "./prompt";

export type GeneratedConceptImage = {
  imageBuffer: Buffer;
  imageMimeType: string;
  imageExt: ".png" | ".jpg" | ".webp";
  providerLabel: string;
  conceptPrompt: string;
};

type GradioFileLike = {
  url?: string;
  path?: string;
  value?: {
    url?: string;
    path?: string;
  };
};

const CAD_PRIORITY_REGEX =
  /\b(gantungan kunci|keychain|bertuliskan|tulisan|teks|ukir(?:an)? huruf|bracket|braket|siku|casing|enclosure|lubang baut|baut|mur|ulir|thread|gear|roda gigi|flange|spacer|adaptor|adapter|engsel|hinge|clamp|klip|clip|holder|dudukan|stand|rak|tray|penyangga|corong|tutup|cap|lid|plat|plate|bingkai|frame|kotak|box|wadah|pipa|pipe)\b/i;

const DIMENSION_SPEC_REGEX = /\b\d+(?:\.\d+)?\s*(?:x|×)\s*\d+/i;

const ORGANIC_FIGURATIVE_REGEX =
  /\b(figur(?:a|ine)?|patung|statue|karakter|character|chibi|anime|maskot|mascot|boneka|plush|miniatur(?:e)?|action figure|kepala|wajah|bust|hewan|animal|kucing|cat|anjing|dog|naga|dragon|dinosaurus|dino(?:saur)?|burung|bird|ikan|fish|kuda|horse|beruang|bear|kelinci|rabbit|panda|rubah|fox|serigala|wolf|singa|lion|harimau|tiger|gajah|elephant|monyet|monkey|robot|mecha|monster|alien|astronot|astronaut|ksatria|knight|pahlawan|superhero|tengkorak|skull|topeng|mask|helm|helmet|sepatu|sneaker|shoe|mobil|car|pesawat|airplane|kapal|ship|pedang|sword|pohon|tree|bunga|flower|jamur|mushroom|kastil|castle|organik|organic|sculpt)\b/i;

/**
 * Classifies whether a text-only prompt should prefer Text-to-Image -> Hunyuan3D
 * (organic/figurative subjects) or Sculta CAD (precision mechanical/dimensional objects).
 */
export function shouldPreferNeural3dForPrompt(prompt: string): boolean {
  const clean = prompt.trim();
  if (!clean) return false;

  if (CAD_PRIORITY_REGEX.test(clean) || DIMENSION_SPEC_REGEX.test(clean)) {
    return false;
  }

  return ORGANIC_FIGURATIVE_REGEX.test(clean);
}

function normalizeHfToken(rawToken?: string): `hf_${string}` | undefined {
  const candidate = rawToken?.trim() || process.env.HF_TOKEN?.trim() || "";
  if (candidate.startsWith("hf_") && candidate.length > 6) {
    return candidate as `hf_${string}`;
  }
  return undefined;
}

function fallbackConceptPrompt(rawPrompt: string): string {
  return `3D printable solid figurine of ${rawPrompt}, single centered object, 3/4 studio view, pure solid white background, matte clay resin finish, clean silhouette, soft even studio lighting, full object visible, no text, no watermark`;
}

export async function build3dConceptImagePrompt(
  rawPrompt: string,
  llmOverride?: LlmOverride
): Promise<string> {
  const clean = rawPrompt.trim();
  if (!clean) {
    return fallbackConceptPrompt("minimalist 3D sculpture");
  }

  try {
    const modelConfig = resolveModel(llmOverride);
    const result = await generateText({
      model: modelConfig.model,
      system: `Convert the user's 3D object request into ONE concise English image-generation prompt optimized for Image-to-3D reconstruction (Hunyuan3D).
Rules:
- Output ONLY the prompt string (1-2 sentences, max 50 words), no quotes or explanation.
- Describe a single centered solid 3D-printable object in a 3/4 front view on a pure solid white background.
- Specify clean matte clay or smooth PLA/resin studio product render, clear silhouette, even lighting, full body/object inside frame.
- Avoid thin floating parts, multiple objects, scenes, backgrounds, or text overlays.`,
      messages: [{ role: "user", content: clean }],
      temperature: resolveTemperature(modelConfig.modelName),
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(15_000),
    });

    const cleaned = stripThinkTags(result.text).replace(/^["']|["']$/g, "").trim();
    if (cleaned.length >= 12) {
      return cleaned.slice(0, 400);
    }
  } catch {
    // Fall back silently if LLM is unconfigured or times out
  }

  return fallbackConceptPrompt(clean);
}

function detectImageType(
  contentType: string | null,
  urlOrName: string
): { mimeType: string; ext: ".png" | ".jpg" | ".webp" } {
  const ct = (contentType ?? "").toLowerCase();
  if (ct.includes("png")) return { mimeType: "image/png", ext: ".png" };
  if (ct.includes("webp")) return { mimeType: "image/webp", ext: ".webp" };
  if (ct.includes("jpeg") || ct.includes("jpg")) {
    return { mimeType: "image/jpeg", ext: ".jpg" };
  }
  const lower = urlOrName.toLowerCase();
  if (lower.includes(".png")) return { mimeType: "image/png", ext: ".png" };
  if (lower.includes(".jpg") || lower.includes(".jpeg")) {
    return { mimeType: "image/jpeg", ext: ".jpg" };
  }
  return { mimeType: "image/webp", ext: ".webp" };
}

function extractImageUrl(item: unknown, spaceHost: string): string | null {
  if (typeof item === "string" && item.length > 0) {
    if (item.startsWith("http") || item.startsWith("data:image/")) {
      return item;
    }
    const cleanHost = spaceHost.replace(/\/+$/, "");
    return `${cleanHost}/gradio_api/file=${item.replace(/^\/+/, "")}`;
  }
  if (!item || typeof item !== "object") {
    return null;
  }
  const obj = item as GradioFileLike;
  const directUrl = obj.url ?? obj.value?.url;
  if (
    typeof directUrl === "string" &&
    (directUrl.startsWith("http") || directUrl.startsWith("data:image/"))
  ) {
    return directUrl;
  }
  const relPath = obj.path ?? obj.value?.path;
  if (typeof relPath === "string" && relPath.length > 0) {
    if (relPath.startsWith("http") || relPath.startsWith("data:image/")) {
      return relPath;
    }
    const cleanHost = spaceHost.replace(/\/+$/, "");
    return `${cleanHost}/gradio_api/file=${relPath.replace(/^\/+/, "")}`;
  }
  return null;
}

async function downloadImageFromUrl(
  url: string,
  hfToken?: `hf_${string}`
): Promise<{
  imageBuffer: Buffer;
  imageMimeType: string;
  imageExt: ".png" | ".jpg" | ".webp";
}> {
  if (url.startsWith("data:image/")) {
    const match = url.match(/^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i);
    if (!match) {
      throw new Error("Format data URI gambar tidak valid.");
    }
    const detected = detectImageType(match[1], "");
    return {
      imageBuffer: Buffer.from(match[2], "base64"),
      imageMimeType: detected.mimeType,
      imageExt: detected.ext,
    };
  }

  const res = await fetch(url, {
    headers: hfToken ? { Authorization: `Bearer ${hfToken}` } : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`Gagal mengunduh gambar konsep (${res.status}).`);
  }
  const contentType = res.headers.get("content-type");
  const arr = await res.arrayBuffer();
  const buf = Buffer.from(arr);
  if (buf.byteLength < 1024) {
    throw new Error("File gambar konsep terlalu kecil atau kosong.");
  }
  const detected = detectImageType(contentType, url);
  return {
    imageBuffer: buf,
    imageMimeType: detected.mimeType,
    imageExt: detected.ext,
  };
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
        reject(
          new Error(
            `${label} melewati batas waktu ${Math.round(timeoutMs / 1000)} detik.`
          )
        );
      }, timeoutMs);
    }),
  ]);
}

async function tryHfInferenceRouter(
  conceptPrompt: string,
  hfToken: `hf_${string}`
): Promise<Omit<GeneratedConceptImage, "providerLabel" | "conceptPrompt">> {
  const res = await fetch(
    "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hfToken}`,
        "Content-Type": "application/json",
        Accept: "image/png",
      },
      body: JSON.stringify({
        inputs: conceptPrompt,
        parameters: {
          width: 1024,
          height: 1024,
          num_inference_steps: 4,
        },
      }),
      signal: AbortSignal.timeout(35_000),
    }
  );
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(
      `HF Router HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ""}`
    );
  }
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.startsWith("image/")) {
    throw new Error(`HF Router tidak mengembalikan gambar (${contentType}).`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength < 1024) {
    throw new Error("HF Router mengembalikan gambar kosong.");
  }
  const detected = detectImageType(contentType, ".png");
  return {
    imageBuffer: buf,
    imageMimeType: detected.mimeType,
    imageExt: detected.ext,
  };
}

async function tryGradioFluxSpace(params: {
  spaceId: "black-forest-labs/FLUX.1-schnell" | "evalstate/flux1_schnell";
  spaceHost: string;
  conceptPrompt: string;
  hfToken?: `hf_${string}`;
}): Promise<Omit<GeneratedConceptImage, "providerLabel" | "conceptPrompt">> {
  const client = await Client.connect(
    params.spaceId,
    params.hfToken ? { token: params.hfToken } : undefined
  );
  try {
    const result = await client.predict("/infer", {
      prompt: params.conceptPrompt,
      seed: 0,
      randomize_seed: true,
      width: 1024,
      height: 1024,
      num_inference_steps: 4,
    });
    const firstItem = Array.isArray(result.data) ? result.data[0] : null;
    const url = extractImageUrl(firstItem, params.spaceHost);
    if (!url) {
      throw new Error(`${params.spaceId} tidak mengembalikan URL gambar.`);
    }
    return await downloadImageFromUrl(url, params.hfToken);
  } finally {
    client.close();
  }
}

async function tryGradioSdxlLightning(params: {
  conceptPrompt: string;
  hfToken?: `hf_${string}`;
}): Promise<Omit<GeneratedConceptImage, "providerLabel" | "conceptPrompt">> {
  const spaceHost = "https://bytedance-sdxl-lightning.hf.space";
  const client = await Client.connect(
    "ByteDance/SDXL-Lightning",
    params.hfToken ? { token: params.hfToken } : undefined
  );
  try {
    const result = await client.predict("/generate_image", {
      prompt: params.conceptPrompt,
      ckpt: "4-Step",
    });
    const firstItem = Array.isArray(result.data) ? result.data[0] : null;
    const url = extractImageUrl(firstItem, spaceHost);
    if (!url) {
      throw new Error("ByteDance/SDXL-Lightning tidak mengembalikan URL gambar.");
    }
    return await downloadImageFromUrl(url, params.hfToken);
  } finally {
    client.close();
  }
}

export async function generateConceptImageWithHf(params: {
  prompt: string;
  llmOverride?: LlmOverride;
  hfToken?: string;
}): Promise<GeneratedConceptImage> {
  const hfToken = normalizeHfToken(params.hfToken);
  const conceptPrompt = await build3dConceptImagePrompt(
    params.prompt,
    params.llmOverride
  );
  const errors: string[] = [];

  if (hfToken) {
    try {
      const img = await tryHfInferenceRouter(conceptPrompt, hfToken);
      return {
        ...img,
        providerLabel: "FLUX.1-schnell (HF Router)",
        conceptPrompt,
      };
    } catch (err: unknown) {
      errors.push(
        `HF Router: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  try {
    const img = await withTimeout(
      tryGradioFluxSpace({
        spaceId: "black-forest-labs/FLUX.1-schnell",
        spaceHost: "https://black-forest-labs-flux-1-schnell.hf.space",
        conceptPrompt,
        hfToken,
      }),
      55_000,
      "FLUX.1-schnell"
    );
    return {
      ...img,
      providerLabel: "FLUX.1-schnell",
      conceptPrompt,
    };
  } catch (err: unknown) {
    errors.push(
      `FLUX.1-schnell: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  try {
    const img = await withTimeout(
      tryGradioFluxSpace({
        spaceId: "evalstate/flux1_schnell",
        spaceHost: "https://evalstate-flux1-schnell.hf.space",
        conceptPrompt,
        hfToken,
      }),
      55_000,
      "evalstate/flux1_schnell"
    );
    return {
      ...img,
      providerLabel: "FLUX.1-schnell",
      conceptPrompt,
    };
  } catch (err: unknown) {
    errors.push(
      `evalstate/flux1_schnell: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  try {
    const img = await withTimeout(
      tryGradioSdxlLightning({ conceptPrompt, hfToken }),
      55_000,
      "SDXL-Lightning"
    );
    return {
      ...img,
      providerLabel: "SDXL-Lightning",
      conceptPrompt,
    };
  } catch (err: unknown) {
    errors.push(
      `SDXL-Lightning: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const quotaHint = hfToken
    ? "Layanan Text-to-Image Hugging Face sedang sibuk."
    : "Tambahkan HF_TOKEN gratis dari huggingface.co/settings/tokens ke .env agar mendapat kuota Text-to-Image & ZeroGPU lebih stabil.";
  throw new AppError(
    ERROR_CODES.AGENT_FAILED,
    `Gagal membuat gambar konsep 3D dari teks. ${quotaHint} Detail: ${errors.join(" | ")}`,
    503
  );
}
