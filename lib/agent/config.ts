import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { AppError, ERROR_CODES } from "@/lib/errors";
import type { LlmOverride, LlmProvider } from "./llm-override";

export const AGENT_CONFIG = {
  maxSteps: 10,
  temperature: 0.2,
  requestTimeoutMs: 120_000,
  scultaTimeoutMs: 150_000,
} as const;

/** Batas waktu satu run agen; di atas ini run RUNNING dianggap terputus. */
export const STALE_RUN_MS = 6 * 60_000;

/** Google menyarankan temperature bawaan (1.0) untuk keluarga Gemini 3. */
export function resolveTemperature(modelName: string): number | undefined {
  return /gemini-3/.test(modelName) ? undefined : AGENT_CONFIG.temperature;
}

export const DEFAULT_GOOGLE_MODEL = "gemini-3.8-flash";
const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";

export type ResolvedModelConfig = {
  provider: LlmProvider;
  modelName: string;
  model: LanguageModel;
};

export type ServerLlmStatus = {
  env_configured: boolean;
  env_provider: LlmProvider | null;
  env_model: string | null;
};

export function resolveModel(override?: LlmOverride): ResolvedModelConfig {
  if (override) {
    if (override.provider === "google") {
      const modelName = override.model?.trim() || DEFAULT_GOOGLE_MODEL;
      const client = createGoogleGenerativeAI({
        apiKey: override.apiKey,
        ...(override.baseUrl ? { baseURL: override.baseUrl } : {}),
      });
      return {
        provider: "google",
        modelName,
        model: client(modelName),
      };
    }

    if (override.provider === "openai") {
      const modelName = override.model?.trim() || DEFAULT_OPENAI_MODEL;
      const client = createOpenAI({
        apiKey: override.apiKey,
        ...(override.baseUrl ? { baseURL: override.baseUrl } : {}),
      });
      return {
        provider: "openai",
        modelName,
        model: client(modelName),
      };
    }

    const modelName = override.model?.trim() || DEFAULT_OPENAI_MODEL;
    const client = createOpenAICompatible({
      name: "custom-llm",
      apiKey: override.apiKey,
      baseURL: override.baseUrl ?? "",
    });
    return {
      provider: "custom",
      modelName,
      model: client(modelName),
    };
  }

  const customBaseUrl = process.env.CUSTOM_LLM_BASE_URL?.trim();
  const customApiKey = process.env.CUSTOM_LLM_API_KEY?.trim();
  const customModel = process.env.CUSTOM_LLM_MODEL?.trim();

  if (customBaseUrl && customApiKey && customModel) {
    const client = createOpenAICompatible({
      name: "custom-llm",
      apiKey: customApiKey,
      baseURL: customBaseUrl,
    });
    return {
      provider: "custom",
      modelName: customModel,
      model: client(customModel),
    };
  }

  const googleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (googleKey) {
    const modelName =
      process.env.GOOGLE_GENERATIVE_AI_MODEL?.trim() || DEFAULT_GOOGLE_MODEL;
    const client = createGoogleGenerativeAI({ apiKey: googleKey });
    return {
      provider: "google",
      modelName,
      model: client(modelName),
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    const modelName = process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
    const client = createOpenAI({ apiKey: openaiKey });
    return {
      provider: "openai",
      modelName,
      model: client(modelName),
    };
  }

  throw new AppError(
    ERROR_CODES.AGENT_FAILED,
    "API key model AI belum dikonfigurasi. Isi di .env.local atau klik menu 'API Key LLM' di bilah atas.",
    503
  );
}

export function previewModelName(override?: LlmOverride): string {
  try {
    return resolveModel(override).modelName.slice(0, 50);
  } catch {
    return "unconfigured";
  }
}

export function getServerLlmStatus(): ServerLlmStatus {
  const customBaseUrl = process.env.CUSTOM_LLM_BASE_URL?.trim();
  const customApiKey = process.env.CUSTOM_LLM_API_KEY?.trim();
  const customModel = process.env.CUSTOM_LLM_MODEL?.trim();

  if (customBaseUrl && customApiKey && customModel) {
    return {
      env_configured: true,
      env_provider: "custom",
      env_model: customModel,
    };
  }

  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) {
    return {
      env_configured: true,
      env_provider: "google",
      env_model:
        process.env.GOOGLE_GENERATIVE_AI_MODEL?.trim() || DEFAULT_GOOGLE_MODEL,
    };
  }

  if (process.env.OPENAI_API_KEY?.trim()) {
    return {
      env_configured: true,
      env_provider: "openai",
      env_model: process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL,
    };
  }

  return {
    env_configured: false,
    env_provider: null,
    env_model: null,
  };
}
