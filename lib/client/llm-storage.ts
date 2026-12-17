import { llmOverrideSchema, type LlmOverride } from "@/lib/agent/llm-override";

const STORAGE_KEY = "printflow.custom_llm_config.v1";
export const LLM_CONFIG_CHANGED_EVENT = "printflow-llm-config-changed";

export type StoredLlmMode = "env" | "google" | "openai" | "custom";

export type StoredLlmConfig = {
  mode: StoredLlmMode;
  apiKey: string;
  baseUrl: string;
  model: string;
};

export const DEFAULT_STORED_LLM_CONFIG: StoredLlmConfig = {
  mode: "env",
  apiKey: "",
  baseUrl: "",
  model: "",
};

export function loadStoredLlmConfig(): StoredLlmConfig {
  if (typeof window === "undefined") {
    return DEFAULT_STORED_LLM_CONFIG;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_STORED_LLM_CONFIG;
    }
    const parsed = JSON.parse(raw) as Partial<StoredLlmConfig>;
    const mode: StoredLlmMode =
      parsed.mode === "google" ||
      parsed.mode === "openai" ||
      parsed.mode === "custom"
        ? parsed.mode
        : "env";
    return {
      mode,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : "",
      model: typeof parsed.model === "string" ? parsed.model : "",
    };
  } catch {
    return DEFAULT_STORED_LLM_CONFIG;
  }
}

export function saveStoredLlmConfig(config: StoredLlmConfig): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  window.dispatchEvent(new Event(LLM_CONFIG_CHANGED_EVENT));
}

export function clearStoredLlmConfig(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(LLM_CONFIG_CHANGED_EVENT));
}

export function getActiveLlmOverride(): LlmOverride | undefined {
  const stored = loadStoredLlmConfig();
  if (stored.mode === "env") {
    return undefined;
  }

  const candidate = {
    provider: stored.mode,
    apiKey: stored.apiKey,
    ...(stored.model.trim() ? { model: stored.model.trim() } : {}),
    ...(stored.baseUrl.trim() ? { baseUrl: stored.baseUrl.trim() } : {}),
  };

  const parsed = llmOverrideSchema.safeParse(candidate);
  return parsed.success ? parsed.data : undefined;
}
