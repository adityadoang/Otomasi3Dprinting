"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Download,
  ImagePlus,
  Loader2,
  RefreshCw,
  Box,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getActiveLlmOverride } from "@/lib/client/llm-storage";
import { shrinkImage } from "@/lib/client/upload-model";
import { cn } from "@/lib/utils";

export type GeneratedModelInfo = {
  file_id: string;
  original_name: string;
  file_format: string;
  size_bytes: number;
  stl_url: string;
  glb_url?: string | null;
  preview_image_url: string | null;
  reference_image_url: string | null;
  sculta_pipe: string;
  engine_label?: string;
  fallback_notice?: string | null;
  attempts?: number;
  geometry_metadata: {
    triangle_count: number;
    volume_cm3: number;
    bounding_box_mm: { x: number; y: number; z: number };
    is_watertight: boolean;
  };
};

type EngineSelection = "auto" | "neural" | "sculta";

const ENGINE_LABELS: Record<EngineSelection, string> = {
  auto: "Pilih otomatis",
  neural: "Dari foto, mirip aslinya (Hunyuan3D)",
  sculta: "Dari teks, ukuran tepat (Sculta)",
};

const TARGET_HEIGHT_OPTIONS = ["50", "80", "100", "120"] as const;

const QUICK_PROMPTS = [
  {
    label: "Gantungan Kunci Nama",
    text: "Gantungan kunci persegi panjang rounded ukuran 55x22x4 mm dengan lubang ring diameter 4 mm di sisi kiri dan teks timbul bertuliskan PRINT",
  },
  {
    label: "Bracket Dinding L",
    text: "Bracket siku bentuk L ukuran 50x40x30 mm ketebalan dinding 4 mm dengan 2 lubang baut diameter 5 mm pada masing-masing sisi",
  },
  {
    label: "Casing / Kotak Berongga",
    text: "Kotak casing elektronik ukuran 70x45x25 mm sudut bevel membulat, berongga di bagian atas dengan ketebalan dinding 2.5 mm",
  },
];

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export function ScultaModelGenerator({
  generated,
  isSeller = false,
  onGenerated,
  onClear,
}: {
  generated: GeneratedModelInfo | null;
  isSeller?: boolean;
  onGenerated: (model: GeneratedModelInfo, promptUsed: string) => void;
  onClear: () => void;
}) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState("");
  const [engineMode, setEngineMode] = useState<EngineSelection>("auto");
  const [targetHeightMm, setTargetHeightMm] = useState<string>("80");
  const [refImage, setRefImage] = useState<File | null>(null);
  const [refPreviewUrl, setRefPreviewUrl] = useState<string | null>(null);
  const [editablePipe, setEditablePipe] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRecompiling, setIsRecompiling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleSelectImage(file: File | undefined) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isImage =
      file.type.startsWith("image/") ||
      lower.endsWith(".png") ||
      lower.endsWith(".jpg") ||
      lower.endsWith(".jpeg") ||
      lower.endsWith(".webp");

    if (!isImage) {
      setErrorMsg("Format gambar tidak didukung. Gunakan PNG, JPG, atau WEBP.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setErrorMsg("Ukuran gambar referensi maksimal 10 MB.");
      return;
    }

    if (refPreviewUrl) {
      URL.revokeObjectURL(refPreviewUrl);
    }
    setErrorMsg(null);
    setRefImage(file);
    setRefPreviewUrl(URL.createObjectURL(file));
  }

  function handleRemoveImage() {
    if (refPreviewUrl) {
      URL.revokeObjectURL(refPreviewUrl);
    }
    setRefImage(null);
    setRefPreviewUrl(null);
  }

  async function callGenerateApi(options: { scultaPipeOverride?: string }) {
    const formData = new FormData();
    if (prompt.trim()) {
      formData.append("prompt", prompt.trim());
    }
    if (refImage) {
      formData.append("image", await shrinkImage(refImage));
    }
    formData.append("engine", engineMode);
    formData.append("target_height_mm", targetHeightMm);
    if (options.scultaPipeOverride) {
      formData.append("sculta_pipe", options.scultaPipeOverride);
    }
    const llmOverride = getActiveLlmOverride();
    if (llmOverride) {
      formData.append("llm_config", JSON.stringify(llmOverride));
    }

    const res = await fetch("/api/models/generate", {
      method: "POST",
      body: formData,
    });

    const data = (await res.json()) as GeneratedModelInfo & {
      error?: { message?: string };
    };

    if (!res.ok || !data.file_id) {
      throw new Error(
        data.error?.message ?? "Gagal membuat model 3D."
      );
    }

    return data;
  }

  async function handleGenerate() {
    if (!prompt.trim() && !refImage) {
      setErrorMsg(
        "Masukkan deskripsi bentuk 3D atau unggah gambar referensi terlebih dahulu."
      );
      return;
    }
    setErrorMsg(null);
    setIsGenerating(true);

    try {
      const data = await callGenerateApi({});
      setEditablePipe(data.sculta_pipe ?? "");
      onGenerated(data, prompt.trim());
      toast.success(
        `Model 3D "${data.original_name}" selesai dibuat.`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal membuat model 3D.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleRecompile() {
    if (!editablePipe.trim()) {
      setErrorMsg("Kode Sculta-Pipe tidak boleh kosong.");
      return;
    }
    setErrorMsg(null);
    setIsRecompiling(true);

    try {
      const data = await callGenerateApi({
        scultaPipeOverride: editablePipe.trim(),
      });
      setEditablePipe(data.sculta_pipe ?? "");
      onGenerated(data, prompt.trim());
      toast.success("Model dibuat ulang.");
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal mengompilasi ulang kode.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsRecompiling(false);
    }
  }

  const showHeightSelector = refImage !== null || engineMode === "neural";

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="model-engine">Cara membuat model</Label>
          <Select
            value={engineMode}
            onValueChange={(val) => {
              if (val === "auto" || val === "neural" || val === "sculta") {
                setEngineMode(val);
              }
            }}
          >
            <SelectTrigger id="model-engine" className="w-full bg-white">
              <SelectValue>{ENGINE_LABELS[engineMode]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(ENGINE_LABELS) as EngineSelection[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {ENGINE_LABELS[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {showHeightSelector && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="target-height">
              Tinggi cetakan
            </Label>
            <Select
              value={targetHeightMm}
              onValueChange={(val) => {
                if (val) setTargetHeightMm(val);
              }}
            >
              <SelectTrigger id="target-height" className="w-full bg-white">
                <SelectValue>{targetHeightMm} mm</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TARGET_HEIGHT_OPTIONS.map((h) => (
                  <SelectItem key={h} value={h}>
                    {h} mm ({Number(h) / 10} cm)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="sculta-prompt">Ceritakan bentuknya</Label>

        <Textarea
          id="sculta-prompt"
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Misalnya gantungan kunci 55 × 22 × 4 mm bertuliskan PRINT"
          className="bg-white"
        />

        <div className="flex flex-wrap gap-1.5 pt-1">
          {QUICK_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => setPrompt(item.text)}
              className="rounded-full border bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 transition-colors hover:border-neutral-300 hover:bg-neutral-50 hover:text-neutral-900"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Foto acuan (boleh kosong)</Label>
        <input
          ref={imageInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            handleSelectImage(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        {refImage && refPreviewUrl ? (
          <div className="flex items-center justify-between gap-3 rounded-md border bg-white p-2.5">
            <div className="flex items-center gap-3 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element -- URL blob lokal */}
              <img
                src={refPreviewUrl}
                alt="Gambar referensi 3D"
                className="h-14 w-14 shrink-0 rounded border object-cover"
              />
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-neutral-800">
                  {refImage.name}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {(refImage.size / 1024).toFixed(1)} KB
                </div>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleRemoveImage}
              aria-label="Hapus gambar referensi"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => imageInputRef.current?.click()}
            className="w-full justify-center gap-2 border-dashed bg-white"
          >
            <ImagePlus className="h-4 w-4 text-neutral-500" />
            <span>Pilih foto .png, .jpg, atau .webp</span>
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          onClick={handleGenerate}
          disabled={isGenerating || isRecompiling}
          className="gap-2"
        >
          {isGenerating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Box className="h-4 w-4" />
          )}
          <span>
            {isGenerating
              ? refImage && engineMode !== "sculta"
                ? "Membuat model dari foto, sekitar satu menit"
                : "Membuat model"
              : generated
                ? "Buat ulang model"
                : "Buat model 3D"}
          </span>
        </Button>

        {generated && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onClear();
              setEditablePipe("");
            }}
          >
            Hapus model
          </Button>
        )}
      </div>

      {errorMsg && (
        <div
          className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700"
          role="alert"
        >
          {errorMsg}
        </div>
      )}

      {generated && (
        <div className="space-y-3 rounded-xl bg-neutral-100 p-4">
          {generated.fallback_notice && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{generated.fallback_notice}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span className="font-mono text-xs font-semibold text-neutral-900">
                {generated.original_name}
              </span>
              {generated.engine_label && (
                <Badge className="bg-neutral-900 text-[10px] text-white">
                  {generated.engine_label}
                </Badge>
              )}
              {generated.geometry_metadata.is_watertight && (
                <Badge className="bg-emerald-600 text-[10px] text-white">
                  Mesh tertutup rapat
                </Badge>
              )}
            </div>

            {isSeller && (
              <a
                href={generated.stl_url}
                download={generated.original_name}
                className={cn(
                  buttonVariants({ variant: "outline", size: "xs" }),
                  "gap-1"
                )}
              >
                <Download className="h-3 w-3" />
                <span>Unduh STL</span>
              </a>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div>
              <span className="text-muted-foreground">Volume:</span>{" "}
              <strong className="font-mono">
                {generated.geometry_metadata.volume_cm3} cm³
              </strong>
            </div>
            <div>
              <span className="text-muted-foreground">Segitiga:</span>{" "}
              <strong className="font-mono">
                {generated.geometry_metadata.triangle_count.toLocaleString(
                  "id-ID"
                )}
              </strong>
            </div>
            <div>
              <span className="text-muted-foreground">Ukuran:</span>{" "}
              <strong className="font-mono">
                {generated.geometry_metadata.bounding_box_mm.x}×
                {generated.geometry_metadata.bounding_box_mm.y}×
                {generated.geometry_metadata.bounding_box_mm.z} mm
              </strong>
            </div>
          </div>

          {isSeller && editablePipe.trim().length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowCode((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-900 hover:underline"
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>
                  {showCode
                    ? "Sembunyikan kode"
                    : "Lihat atau ubah kodenya"}
                </span>
              </button>

              {showCode && (
                <div className="mt-2 space-y-2">
                  <Textarea
                    rows={7}
                    value={editablePipe}
                    onChange={(e) => setEditablePipe(e.target.value)}
                    className="font-mono text-xs"
                  />
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={handleRecompile}
                      disabled={isRecompiling}
                      className="gap-1.5"
                    >
                      {isRecompiling ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      <span>Buat ulang dari kode</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
