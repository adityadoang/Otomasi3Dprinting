import { afterEach, describe, expect, it } from "vitest";
import {
  getServerLlmStatus,
  previewModelName,
  resolveModel,
} from "@/lib/agent/config";
import { llmOverrideSchema } from "@/lib/agent/llm-override";

const ENV_KEYS = [
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "GOOGLE_GENERATIVE_AI_MODEL",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "CUSTOM_LLM_BASE_URL",
  "CUSTOM_LLM_API_KEY",
  "CUSTOM_LLM_MODEL",
] as const;

const savedEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) {
  savedEnv[key] = process.env[key];
}

function clearLlmEnv() {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
}

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe("Custom LLM configuration & provider resolution", () => {
  it("resolves custom OpenAI-compatible provider from server env vars", () => {
    clearLlmEnv();
    process.env.CUSTOM_LLM_BASE_URL = "https://openrouter.ai/api/v1";
    process.env.CUSTOM_LLM_API_KEY = "sk-or-test-key";
    process.env.CUSTOM_LLM_MODEL = "google/gemini-2.0-flash-001";

    const resolved = resolveModel();
    expect(resolved.provider).toBe("custom");
    expect(resolved.modelName).toBe("google/gemini-2.0-flash-001");

    const status = getServerLlmStatus();
    expect(status).toEqual({
      env_configured: true,
      env_provider: "custom",
      env_model: "google/gemini-2.0-flash-001",
    });
  });

  it("prioritizes UI override over server env vars for google, openai, and custom", () => {
    clearLlmEnv();
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "env-google-key";

    const customOverride = resolveModel({
      provider: "custom",
      apiKey: "sk-groq-override",
      baseUrl: "https://api.groq.com/openai/v1",
      model: "llama-3.3-70b-versatile",
    });
    expect(customOverride.provider).toBe("custom");
    expect(customOverride.modelName).toBe("llama-3.3-70b-versatile");

    const openaiOverride = resolveModel({
      provider: "openai",
      apiKey: "sk-openai-override",
      model: "gpt-4o",
    });
    expect(openaiOverride.provider).toBe("openai");
    expect(openaiOverride.modelName).toBe("gpt-4o");

    const googleOverride = resolveModel({
      provider: "google",
      apiKey: "AIza-override",
    });
    expect(googleOverride.provider).toBe("google");
    expect(googleOverride.modelName).toBe("gemini-2.0-flash");
  });

  it("validates llmOverrideSchema rules for custom and standard providers", () => {
    expect(
      llmOverrideSchema.safeParse({
        provider: "custom",
        apiKey: "sk-test",
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-chat",
      }).success
    ).toBe(true);

    expect(
      llmOverrideSchema.safeParse({
        provider: "custom",
        apiKey: "sk-test",
        baseUrl: "ftp://invalid.local",
        model: "deepseek-chat",
      }).success
    ).toBe(false);

    expect(
      llmOverrideSchema.safeParse({
        provider: "custom",
        apiKey: "sk-test",
        baseUrl: "https://api.deepseek.com/v1",
      }).success
    ).toBe(false);
  });

  it("truncates previewModelName to 50 chars to fit VarChar(50)", () => {
    const longModel = "a".repeat(80);
    const preview = previewModelName({
      provider: "custom",
      apiKey: "sk-test",
      baseUrl: "https://openrouter.ai/api/v1",
      model: longModel,
    });
    expect(preview.length).toBe(50);
  });
});
