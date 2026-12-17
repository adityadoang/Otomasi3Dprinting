import { z } from "zod";

export type LlmProvider = "google" | "openai" | "custom";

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
      try {
        const parsed = new URL(val.baseUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["baseUrl"],
            message: "Base URL harus diawali http:// atau https://.",
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["baseUrl"],
          message: "Format Base URL tidak valid.",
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
    defaultModel: "google/gemini-2.0-flash-001",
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
  {
    id: "ollama",
    label: "Ollama Lokal",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "qwen2.5:14b",
    apiKeyHint: "ollama",
  },
];
