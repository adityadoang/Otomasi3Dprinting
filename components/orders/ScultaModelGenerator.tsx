"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Download,
  History,
  ImagePlus,
  Loader2,
  RefreshCw,
  Box,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import type { PrintabilityReport } from "@/lib/geometry/postprocess-types";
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
  version?: number;
  parent_file_id?: string | null;
  revision_instruction?: string | null;
  revision_mode?: "instant_postprocess" | "sculta_patch" | "neural_regen";
  change_summary?: string | null;
  geometry_metadata: {
    triangle_count: number;
    volume_cm3: number;
    bounding_box_mm: { x: number; y: number; z: number };
    is_watertight: boolean;
    warnings?: string[];
    printability?: PrintabilityReport;
  };
  printability?: PrintabilityReport;
};

type EngineSelection = "auto" | "neural" | "sculta";

const ENGINE_LABELS: Record<EngineSelection, string> = {
  auto: "Pilih otomatis (CAD presisi / AI artistik)",
  neural: "AI Artistik — dari foto atau teks (Hunyuan3D)",
  sculta: "CAD Presisi mm (Sculta)",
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
  {
    label: "Figur Kucing Astronot",
    text: "Figur patung kucing chibi duduk memakai helm astronot kecil, pose solid untuk pajangan 3D print",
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
  const [widthMm, setWidthMm] = useState<string>("");
  const [depthMm, setDepthMm] = useState<string>("");
  const [heightMm, setHeightMm] = useState<string>("");
  const [proportionalScale, setProportionalScale] = useState<boolean>(true);
  const [refImage, setRefImage] = useState<File | null>(null);
  const [refPreviewUrl, setRefPreviewUrl] = useState<string | null>(null);
  const [editablePipe, setEditablePipe] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRecompiling, setIsRecompiling] = useState(false);
  const [isRevising, setIsRevising] = useState(false);
  const [revisionInput, setRevisionInput] = useState("");
  const [versions, setVersions] = useState<GeneratedModelInfo[]>([]);
  const [activeVersionIdx, setActiveVersionIdx] = useState(0);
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
    if (widthMm.trim()) formData.append("width_mm", widthMm.trim());
    if (depthMm.trim()) formData.append("depth_mm", depthMm.trim());
    if (heightMm.trim()) formData.append("height_mm", heightMm.trim());
    formData.append("proportional", String(proportionalScale));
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
      const v1: GeneratedModelInfo = { ...data, version: data.version ?? 1 };
      setVersions([v1]);
      setActiveVersionIdx(0);
      setRevisionInput("");
      setEditablePipe(v1.sculta_pipe ?? "");
      onGenerated(v1, prompt.trim());
      toast.success(
        `Model 3D "${v1.original_name}" selesai dibuat.`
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
      const currentList = versions.length > 0 ? versions : generated ? [generated] : [];
      const nextVersionNum = currentList.length + 1;
      const nextItem: GeneratedModelInfo = {
        ...data,
        version: nextVersionNum,
        parent_file_id: generated?.file_id ?? null,
        revision_instruction: "Edit kode Sculta manual",
        revision_mode: "sculta_patch",
        change_summary: "Kompilasi ulang dari kode Sculta-Pipe yang diubah manual",
      };
      const nextList = [...currentList, nextItem];
      setVersions(nextList);
      setActiveVersionIdx(nextList.length - 1);
      setEditablePipe(nextItem.sculta_pipe ?? "");
      onGenerated(nextItem, prompt.trim());
      toast.success(`Versi v${nextVersionNum} dibuat ulang dari kode.`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal mengompilasi ulang kode.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsRecompiling(false);
    }
  }

  function handleSelectVersion(idx: number) {
    const list = versions.length > 0 ? versions : generated ? [generated] : [];
    const target = list[idx];
    if (!target) return;
    setActiveVersionIdx(idx);
    setEditablePipe(target.sculta_pipe ?? "");
    setErrorMsg(null);
    onGenerated(target, prompt.trim());
  }

  async function handleRevise(
    instructionOverride?: string,
    options?: { voxelFallback?: boolean }
  ) {
    if (!generated) return;
    const instruction = (instructionOverride ?? revisionInput).trim();
    if (!instruction && !options?.voxelFallback) {
      setErrorMsg("Masukkan instruksi revisi atau pilih salah satu saran cepat.");
      return;
    }

    setErrorMsg(null);
    setIsRevising(true);

    const currentList = versions.length > 0 ? versions : [generated];
    const currentVersionNum = generated.version ?? currentList.length;
    const history = currentList
      .filter((v) => v.revision_instruction)
      .map((v, i) => ({
        version: v.version ?? i + 1,
        instruction: v.revision_instruction ?? "",
        mode: v.revision_mode,
      }));

    try {
      const parsedW = widthMm.trim() ? Number.parseFloat(widthMm) : undefined;
      const parsedD = depthMm.trim() ? Number.parseFloat(depthMm) : undefined;
      const parsedH = heightMm.trim() ? Number.parseFloat(heightMm) : undefined;

      const payload: Record<string, unknown> = {
        base_file_id: generated.file_id,
        base_stl_url: generated.stl_url,
        base_original_name: generated.original_name,
        base_sculta_pipe: editablePipe.trim() || generated.sculta_pipe || null,
        base_prompt: prompt.trim() || null,
        base_engine:
          (editablePipe.trim() || generated.sculta_pipe) ? "sculta" : "neural",
        base_bounding_box_mm: generated.geometry_metadata.bounding_box_mm,
        base_printability:
          generated.printability ?? generated.geometry_metadata.printability ?? null,
        revision_instruction: instruction,
        current_version: currentVersionNum,
        history,
        proportional: proportionalScale,
        ...(options?.voxelFallback ? { voxel_fallback: true } : {}),
        ...(parsedW && parsedW >= 5 && parsedW <= 500 ? { width_mm: parsedW } : {}),
        ...(parsedD && parsedD >= 5 && parsedD <= 500 ? { depth_mm: parsedD } : {}),
        ...(parsedH && parsedH >= 5 && parsedH <= 500 ? { height_mm: parsedH } : {}),
      };

      const llmOverride = getActiveLlmOverride();
      if (llmOverride) {
        payload.llm_config = llmOverride;
      }

      const res = await fetch("/api/models/revise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as GeneratedModelInfo & {
        error?: { message?: string };
      };
      if (!res.ok || !data.file_id) {
        throw new Error(data.error?.message ?? "Gagal merevisi model 3D.");
      }

      const nextList = [...currentList, data];
      setVersions(nextList);
      setActiveVersionIdx(nextList.length - 1);
      setEditablePipe(data.sculta_pipe ?? "");
      if (!instructionOverride) {
        setRevisionInput("");
      }
      onGenerated(data, prompt.trim());
      toast.success(
        `Revisi v${data.version ?? nextList.length} selesai (${data.revision_mode === "instant_postprocess" ? "instan" : data.revision_mode === "sculta_patch" ? "Sculta CAD" : "AI Artistik"}).`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal merevisi model 3D.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsRevising(false);
    }
  }

  const showHeightSelector = refImage !== null || engineMode !== "sculta";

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

        <div className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-xs font-medium text-neutral-700">
              Dimensi target eksplisit (opsional, mm)
            </Label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-neutral-600">
              <input
                type="checkbox"
                checked={proportionalScale}
                onChange={(e) => setProportionalScale(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-neutral-300"
              />
              <span>Skala proporsional</span>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="dim-width" className="text-[11px] text-muted-foreground">
                Lebar (X)
              </Label>
              <Input
                id="dim-width"
                type="number"
                min={5}
                max={500}
                step="0.5"
                value={widthMm}
                onChange={(e) => setWidthMm(e.target.value)}
                placeholder="Auto"
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dim-depth" className="text-[11px] text-muted-foreground">
                Kedalaman (Y)
              </Label>
              <Input
                id="dim-depth"
                type="number"
                min={5}
                max={500}
                step="0.5"
                value={depthMm}
                onChange={(e) => setDepthMm(e.target.value)}
                placeholder="Auto"
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dim-height" className="text-[11px] text-muted-foreground">
                Tinggi (Z)
              </Label>
              <Input
                id="dim-height"
                type="number"
                min={5}
                max={500}
                step="0.5"
                value={heightMm}
                onChange={(e) => setHeightMm(e.target.value)}
                placeholder="Auto"
                className="h-8 bg-white text-xs"
              />
            </div>
          </div>
        </div>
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
              ? refImage || engineMode === "neural"
                ? "Membuat model 3D AI (sekitar 1 menit)..."
                : "Merancang & menyempurnakan model 3D..."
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
              setVersions([]);
              setActiveVersionIdx(0);
              setRevisionInput("");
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

      {generated && (() => {
        const report =
          generated.printability ?? generated.geometry_metadata.printability;
        const versionList = versions.length > 0 ? versions : [generated];
        const prevVersion =
          activeVersionIdx > 0 ? versionList[activeVersionIdx - 1] : null;
        const volDelta = prevVersion
          ? Math.round(
              (generated.geometry_metadata.volume_cm3 -
                prevVersion.geometry_metadata.volume_cm3) *
                1000
            ) / 1000
          : null;
        const hasSculta = Boolean(editablePipe.trim() || generated.sculta_pipe);

        const quickChips: Array<{
          label: string;
          instruction: string;
          voxelFallback?: boolean;
        }> = [];
        if (report?.exceeds_build_plate) {
          quickChips.push({
            label: "Kecilkan agar muat build plate",
            instruction: "Kecilkan agar muat build plate",
          });
        }
        if (report?.repair.needs_remesh_or_thickening) {
          quickChips.push({
            label: "Perbaiki (Voxel Remesh)",
            instruction: "Perbaiki mesh dengan voxel remesh",
            voxelFallback: true,
          });
        }
        if (report?.overhang.needs_supports) {
          quickChips.push({
            label: "Kurangi overhang & alas datar",
            instruction: "Kurangi overhang ekstrem dan pastikan alas datar di Z=0",
          });
        }
        quickChips.push(
          { label: "Perbesar 20%", instruction: "Perbesar 20%" },
          { label: "Perkecil 20%", instruction: "Perkecil 20%" }
        );
        if (hasSculta) {
          quickChips.push(
            { label: "Haluskan sudut (bevel)", instruction: "Haluskan semua sudut utama dengan bevel yang lebih mulus" },
            { label: "Tebalkan dinding +1 mm", instruction: "Tebalkan ketebalan dinding utama sebesar 1 mm" }
          );
        }

        return (
        <div className="space-y-3 rounded-xl bg-neutral-100 p-4">
          {versionList.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-200 pb-2.5">
              <span className="inline-flex items-center gap-1 pr-1 text-[11px] font-medium text-neutral-600">
                <History className="h-3.5 w-3.5" />
                Versi:
              </span>
              {versionList.map((v, idx) => {
                const vLabel = `v${v.version ?? idx + 1}`;
                const isActive = idx === activeVersionIdx;
                return (
                  <button
                    key={`${v.file_id}-${idx}`}
                    type="button"
                    onClick={() => handleSelectVersion(idx)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                      isActive
                        ? "bg-neutral-900 text-white"
                        : "border bg-white text-neutral-700 hover:bg-neutral-50"
                    )}
                  >
                    {vLabel}
                  </button>
                );
              })}
              {volDelta !== null && (
                <span className="ml-auto font-mono text-[11px] text-neutral-600">
                  Δ Vol: {volDelta >= 0 ? "+" : ""}
                  {volDelta} cm³
                </span>
              )}
            </div>
          )}

          {generated.change_summary && (
            <div className="rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-[11px] text-neutral-700">
              <span className="font-semibold text-neutral-900">
                v{generated.version ?? activeVersionIdx + 1}:
              </span>{" "}
              {generated.change_summary}
            </div>
          )}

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
              {report ? (
                <Badge
                  className={cn(
                    "text-[10px] text-white",
                    report.is_printable ? "bg-emerald-600" : "bg-amber-600"
                  )}
                >
                  {report.is_printable ? "Siap Cetak" : "Perlu Perhatian"}
                </Badge>
              ) : (
                generated.geometry_metadata.is_watertight && (
                  <Badge className="bg-emerald-600 text-[10px] text-white">
                    Mesh tertutup rapat
                  </Badge>
                )
              )}
              {report?.repair.auto_repaired && (
                <Badge variant="outline" className="bg-white text-[10px]">
                  Auto-Repaired
                </Badge>
              )}
              {report?.decimation.decimated && (
                <Badge variant="outline" className="bg-white text-[10px]">
                  Decimated {report.decimation.triangles_before.toLocaleString("id-ID")}→
                  {report.decimation.triangles_after.toLocaleString("id-ID")}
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

          {report && (report.warnings.length > 0 || report.recommended_actions.length > 0) && (
            <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50/90 p-2.5 text-[11px] text-amber-900">
              <div className="font-semibold">
                Catatan Kelayakan Cetak ({report.processor === "python_trimesh" ? "trimesh" : "TS"})
              </div>
              {report.warnings.map((w, idx) => (
                <div key={`w-${idx}`}>• {w}</div>
              ))}
              {report.recommended_actions.length > 0 && (
                <div className="pt-1 text-amber-800">
                  <span className="font-medium">Saran:</span>{" "}
                  {report.recommended_actions.join(" ")}
                </div>
              )}
            </div>
          )}

          {generated.reference_image_url && !refImage && (
            <div className="flex items-center gap-3 rounded-md border bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- URL gambar konsep hasil Text-to-Image */}
              <img
                src={generated.reference_image_url}
                alt="Gambar konsep AI untuk Hunyuan3D"
                className="h-12 w-12 shrink-0 rounded border object-cover"
              />
              <div className="text-[11px] text-neutral-600">
                <div className="font-medium text-neutral-800">
                  Gambar konsep AI yang dipakai Hunyuan3D
                </div>
                <div>
                  Dibuat otomatis dari teks sebelum direkonstruksi ke mesh 3D.
                </div>
              </div>
            </div>
          )}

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
                      disabled={isRecompiling || isRevising}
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

          <div className="space-y-2.5 rounded-lg border border-neutral-200 bg-white p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900">
              <Sparkles className="h-3.5 w-3.5 text-neutral-700" />
              <span>Revisi model ini (v{generated.version ?? activeVersionIdx + 1})</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {quickChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isRevising || isGenerating || isRecompiling}
                  onClick={() =>
                    void handleRevise(chip.instruction, {
                      voxelFallback: chip.voxelFallback,
                    })
                  }
                  className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-700 transition-colors hover:border-neutral-300 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <Textarea
              rows={2}
              value={revisionInput}
              onChange={(e) => setRevisionInput(e.target.value)}
              placeholder={
                hasSculta
                  ? "Contoh: tebalkan dinding jadi 4 mm, geser lubang 2 mm ke kiri, atau perbesar 20%"
                  : "Contoh: perbesar tinggi jadi 120 mm, tambahkan alas datar, atau perbaiki mesh"
              }
              className="text-xs"
              disabled={isRevising}
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                Skala & repair instan (~2 dtk) • Ubah bentuk otomatis jadi versi baru
              </span>
              <Button
                type="button"
                size="sm"
                disabled={isRevising || isGenerating || isRecompiling}
                onClick={() => void handleRevise()}
                className="gap-1.5"
              >
                {isRevising ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{isRevising ? "Merevisi..." : "Terapkan revisi"}</span>
              </Button>
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}
