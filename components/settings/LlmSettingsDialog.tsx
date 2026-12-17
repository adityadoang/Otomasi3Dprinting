"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CUSTOM_LLM_PRESETS,
  llmOverrideSchema,
} from "@/lib/agent/llm-override";
import {
  clearStoredLlmConfig,
  LLM_CONFIG_CHANGED_EVENT,
  loadStoredLlmConfig,
  saveStoredLlmConfig,
  type StoredLlmConfig,
  type StoredLlmMode,
} from "@/lib/client/llm-storage";

type ServerLlmStatusResponse = {
  env_configured: boolean;
  env_provider: "google" | "openai" | "custom" | null;
  env_model: string | null;
};

const MODE_LABELS: Record<StoredLlmMode, string> = {
  env: "Default Server (.env.local)",
  google: "Google Gemini (Custom Key)",
  openai: "OpenAI (Custom Key)",
  custom: "Custom OpenAI-Compatible (OpenRouter / Groq / Ollama / dll.)",
};

export function LlmSettingsDialog() {
  const [open, setOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<StoredLlmMode>("env");
  const [formState, setFormState] = useState<StoredLlmConfig>({
    mode: "env",
    apiKey: "",
    baseUrl: "",
    model: "",
  });
  const [showKey, setShowKey] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [serverStatus, setServerStatus] =
    useState<ServerLlmStatusResponse | null>(null);

  useEffect(() => {
    const syncFromStorage = () => {
      const stored = loadStoredLlmConfig();
      setActiveMode(stored.mode);
      setFormState(stored);
    };

    syncFromStorage();
    window.addEventListener(LLM_CONFIG_CHANGED_EVENT, syncFromStorage);
    return () => {
      window.removeEventListener(LLM_CONFIG_CHANGED_EVENT, syncFromStorage);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    async function loadServerStatus() {
      try {
        const res = await fetch("/api/llm/status", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as ServerLlmStatusResponse;
        if (active) {
          setServerStatus(data);
        }
      } catch {
        // Ignore network error while reading status
      }
    }
    void loadServerStatus();
    return () => {
      active = false;
    };
  }, [open]);

  function handleModeChange(nextMode: StoredLlmMode) {
    setFormError(null);
    setFormState((prev) => {
      const defaultModel =
        nextMode === "google"
          ? "gemini-3.8-flash"
          : nextMode === "openai"
            ? "gpt-4o-mini"
            : nextMode === "custom"
              ? prev.model || "google/gemini-3.8-flash"
              : "";
      const defaultBaseUrl =
        nextMode === "custom"
          ? prev.baseUrl || "https://openrouter.ai/api/v1"
          : "";
      return {
        ...prev,
        mode: nextMode,
        model: nextMode === prev.mode ? prev.model : defaultModel,
        baseUrl: nextMode === prev.mode ? prev.baseUrl : defaultBaseUrl,
      };
    });
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (formState.mode === "env") {
      clearStoredLlmConfig();
      setActiveMode("env");
      setOpen(false);
      toast.success("Menggunakan konfigurasi LLM default server (.env.local).");
      return;
    }

    const parsed = llmOverrideSchema.safeParse({
      provider: formState.mode,
      apiKey: formState.apiKey,
      ...(formState.model.trim() ? { model: formState.model.trim() } : {}),
      ...(formState.baseUrl.trim() ? { baseUrl: formState.baseUrl.trim() } : {}),
    });

    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ?? "Konfigurasi API key tidak valid."
      );
      return;
    }

    saveStoredLlmConfig({
      mode: formState.mode,
      apiKey: parsed.data.apiKey,
      baseUrl: parsed.data.baseUrl ?? "",
      model: parsed.data.model ?? "",
    });
    setActiveMode(formState.mode);
    setOpen(false);
    toast.success(
      `Custom API key (${formState.mode.toUpperCase()}) aktif di browser ini.`
    );
  }

  function handleResetToEnv() {
    clearStoredLlmConfig();
    setFormState({ mode: "env", apiKey: "", baseUrl: "", model: "" });
    setActiveMode("env");
    setFormError(null);
    setOpen(false);
    toast.info("Override browser dihapus. Kembali ke default server.");
  }

  const hasCustomOverride = activeMode !== "env";

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setFormState(loadStoredLlmConfig());
          setFormError(null);
          setOpen(true);
        }}
        className="gap-1.5"
      >
        <KeyRound className="h-3.5 w-3.5" />
        <span className="hidden md:inline">API Key LLM</span>
        {hasCustomOverride && (
          <Badge className="h-4 bg-emerald-600 px-1.5 text-[10px] text-white">
            Custom
          </Badge>
        )}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-neutral-900" />
              <span>Pengaturan Custom API Key LLM (BYOK)</span>
            </DialogTitle>
            <DialogDescription>
              Gunakan API key pribadi untuk Gemini, OpenAI, atau endpoint OpenAI-compatible (OpenRouter, Groq, DeepSeek, Ollama).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="llm-mode">Sumber Provider LLM</Label>
              <Select
                value={formState.mode}
                onValueChange={(val) => {
                  if (val) handleModeChange(val as StoredLlmMode);
                }}
              >
                <SelectTrigger id="llm-mode" className="w-full">
                  <SelectValue>{MODE_LABELS[formState.mode]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(MODE_LABELS) as StoredLlmMode[]).map((mode) => (
                    <SelectItem key={mode} value={mode}>
                      {MODE_LABELS[mode]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {formState.mode === "env" ? (
              <div className="rounded-lg border bg-neutral-50 p-3 text-xs leading-relaxed text-neutral-700">
                <div className="font-semibold text-neutral-900">
                  Status Server (.env.local)
                </div>
                {serverStatus === null ? (
                  <p className="mt-1 text-muted-foreground">
                    Memeriksa konfigurasi server...
                  </p>
                ) : serverStatus.env_configured ? (
                  <p className="mt-1 text-emerald-700">
                    Terkonfigurasi:{" "}
                    <strong>{serverStatus.env_provider?.toUpperCase()}</strong>{" "}
                    (model <code>{serverStatus.env_model}</code>).
                  </p>
                ) : (
                  <p className="mt-1 text-amber-700">
                    Belum ada API key di <code>.env.local</code> server. Pilih salah satu opsi custom di atas untuk langsung menjalankan agen dari browser.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {formState.mode === "custom" && (
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">
                      Preset Cepat OpenAI-Compatible
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                      {CUSTOM_LLM_PRESETS.map((preset) => (
                        <Button
                          key={preset.id}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            setFormState((prev) => ({
                              ...prev,
                              baseUrl: preset.baseUrl,
                              model: preset.defaultModel,
                            }))
                          }
                        >
                          {preset.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {formState.mode === "custom" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="llm-base-url">Base URL Endpoint</Label>
                    <Input
                      id="llm-base-url"
                      value={formState.baseUrl}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          baseUrl: e.target.value,
                        }))
                      }
                      placeholder="https://openrouter.ai/api/v1"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="llm-api-key">API Key</Label>
                  <div className="flex gap-1.5">
                    <Input
                      id="llm-api-key"
                      type={showKey ? "text" : "password"}
                      value={formState.apiKey}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          apiKey: e.target.value,
                        }))
                      }
                      placeholder={
                        formState.mode === "google"
                          ? "AIza..."
                          : formState.mode === "openai"
                            ? "sk-..."
                            : "sk-or-v1-... atau key provider Anda"
                      }
                      autoComplete="off"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setShowKey((prev) => !prev)}
                      aria-label={
                        showKey ? "Sembunyikan API key" : "Tampilkan API key"
                      }
                    >
                      {showKey ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="llm-model">
                    Nama Model{" "}
                    {formState.mode !== "custom" && (
                      <span className="font-normal text-muted-foreground">
                        (opsional)
                      </span>
                    )}
                  </Label>
                  <Input
                    id="llm-model"
                    value={formState.model}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        model: e.target.value,
                      }))
                    }
                    placeholder={
                      formState.mode === "google"
                        ? "gemini-3.8-flash"
                        : formState.mode === "openai"
                          ? "gpt-4o-mini"
                          : "google/gemini-3.8-flash"
                    }
                  />
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-md border border-neutral-200 bg-neutral-50 p-2.5 text-[11px] leading-relaxed text-neutral-900">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-neutral-900" />
              <span>
                API key custom disimpan hanya di <code>localStorage</code> browser Anda, dikirim ke server hanya saat menjalankan agen, dan tidak pernah disimpan ke database.
              </span>
            </div>

            {formError && (
              <p className="text-xs font-medium text-red-600" role="alert">
                {formError}
              </p>
            )}

            <DialogFooter className="gap-2 sm:justify-between">
              {hasCustomOverride ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetToEnv}
                  className="gap-1.5 text-red-600 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus Custom Key</span>
                </Button>
              ) : (
                <div />
              )}

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                >
                  Batal
                </Button>
                <Button type="submit">Simpan Pengaturan</Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
