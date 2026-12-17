import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().optional().default(""),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional().default(""),
  GOOGLE_GENERATIVE_AI_MODEL: z.string().optional().default("gemini-2.0-flash"),
  OPENAI_API_KEY: z.string().optional().default(""),
  OPENAI_MODEL: z.string().optional().default("gpt-4o-mini"),
  CUSTOM_LLM_BASE_URL: z.string().optional().default(""),
  CUSTOM_LLM_API_KEY: z.string().optional().default(""),
  CUSTOM_LLM_MODEL: z.string().optional().default(""),
  HF_TOKEN: z.string().optional().default(""),
  DEMO_MODE_ENABLED: z.string().optional().default("true"),
  NEXT_PUBLIC_APP_NAME: z.string().optional().default("PrintFlow Agent"),
});

export function getEnv() {
  return envSchema.parse(process.env);
}

export function isDemoModeEnabled(): boolean {
  return (process.env.DEMO_MODE_ENABLED ?? "true").toLowerCase() === "true";
}
