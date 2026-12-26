import { z } from "zod";

export type LlmProvider = "google" | "openai" | "custom";

/**
 * Server menghubungi alamat ini, jadi hanya penyedia berikut yang boleh dipakai.
 * Alamat lain, misalnya Ollama, diisi lewat CUSTOM_LLM_BASE_URL di server.
 */
const ALLOWED_LLM_ORIGINS = new Set([
  "https://openrouter.ai",
  "https://api.groq.com",
  "https://api.deepseek.com",
  "https://api.openai.com",
  "https://generativelanguage.googleapis.com",
]);

function isAllowedLlmUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      ALLOWED_LLM_ORIGINS.has(url.origin) && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

export const llmOverrideSchema = z
  .object({
    provider: z.enum(["google", "openai", "custom"]),
    apiKey: z
      .string()
      .trim()
      .min(1, "API key wajib diisi.")
      .max(500, "API key terlalu panjang."),
    model: z
      .string()
      .trim()
      .min(1, "Nama model tidak boleh kosong.")
      .max(120, "Nama model maksimal 120 karakter.")
      .optional(),
    baseUrl: z.string().trim().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.baseUrl && val.baseUrl.length > 0) {
      if (!isAllowedLlmUrl(val.baseUrl)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["baseUrl"],
          message:
            "Alamat LLM tidak didukung. Pakai OpenRouter, Groq, DeepSeek, OpenAI, atau Gemini.",
        });
      }
    }

    if (val.provider === "custom") {
      if (!val.baseUrl || val.baseUrl.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["baseUrl"],
          message: "Base URL wajib diisi untuk provider Custom OpenAI-Compatible.",
        });
      }
      if (!val.model || val.model.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["model"],
          message: "Nama model wajib diisi untuk provider Custom OpenAI-Compatible.",
        });
      }
    }
  });

export type LlmOverride = z.infer<typeof llmOverrideSchema>;

export type CustomLlmPreset = {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
  apiKeyHint: string;
};

export const CUSTOM_LLM_PRESETS: CustomLlmPreset[] = [
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "google/gemini-3.8-flash",
    apiKeyHint: "sk-or-v1-...",
  },
  {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    apiKeyHint: "gsk_...",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    apiKeyHint: "sk-...",
  },
];
