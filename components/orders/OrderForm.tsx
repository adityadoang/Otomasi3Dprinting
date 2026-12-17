"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { utcDateToWibLocalInput, wibLocalToUtcDate } from "@/lib/utils/time";
import { FileUploader } from "./FileUploader";
import { Model3DViewer } from "./Model3DViewer";
import {
  ScultaModelGenerator,
  type GeneratedModelInfo,
} from "./ScultaModelGenerator";

export type CustomerOption = {
  id: string;
  name: string;
  contact: string;
};

type FilamentOption = {
  id: string;
  material_code: "PLA" | "PETG" | "ABS" | "RESIN_STD";
  color_name: string;
  brand: string;
  available_grams: number;
};

const orderFormSchema = z.object({
  customer_id: z.string().uuid("Pilih pelanggan terlebih dahulu."),
  material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"], {
    message: "Pilih material cetak.",
  }),
  color_name: z.string().min(1, "Pilih warna filamen/resin."),
  quantity: z
    .number({ message: "Jumlah harus berupa angka." })
    .int("Jumlah harus bilangan bulat.")
    .min(1, "Jumlah minimal 1 unit.")
    .max(500, "Jumlah maksimal 500 unit."),
  post_processing: z.enum([
    "NONE",
    "BASIC_SANDING",
    "PAINTING",
    "ASSEMBLY",
  ]),
  deadline_local: z.string().min(1, "Tentukan deadline pesanan."),
  notes: z.string().max(2000, "Catatan maksimal 2000 karakter.").optional(),
});

const MATERIAL_LABELS: Record<FilamentOption["material_code"], string> = {
  PLA: "PLA (Serbaguna)",
  PETG: "PETG (Kuat & Tahan Panas)",
  ABS: "ABS (Teknikal)",
  RESIN_STD: "Resin Standar (Detail Tinggi)",
};

const POST_PROCESSING_LABELS: Record<string, string> = {
  NONE: "Tanpa Post-Processing (Rp0)",
  BASIC_SANDING: "Amplas Dasar (+Rp5.000)",
  PAINTING: "Cat / Finishing (+Rp15.000)",
  ASSEMBLY: "Perakitan (+Rp10.000)",
};

export function OrderForm({ customers }: { customers: CustomerOption[] }) {
  const router = useRouter();
  const [filaments, setFilaments] = useState<FilamentOption[]>([]);
  const [inputMode, setInputMode] = useState<"upload" | "sculta">("upload");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(
    null
  );
  const [generatedModel, setGeneratedModel] =
    useState<GeneratedModelInfo | null>(null);
  const [customerId, setCustomerId] = useState<string>(customers[0]?.id ?? "");
  const [materialCode, setMaterialCode] =
    useState<FilamentOption["material_code"]>("PLA");
  const [colorName, setColorName] = useState<string>("Putih");
  const [quantity, setQuantity] = useState<string>("5");
  const [postProcessing, setPostProcessing] = useState<string>("NONE");
  const [deadlineLocal, setDeadlineLocal] = useState<string>(() => {
    const threeDaysAhead = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    return utcDateToWibLocalInput(threeDaysAhead);
  });
  const [notes, setNotes] = useState<string>("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadFilaments() {
      try {
        const res = await fetch("/api/filaments", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { items: FilamentOption[] };
        if (active) {
          setFilaments(data.items ?? []);
        }
      } catch {
        // Keep fallback empty state if unavailable
      }
    }
    void loadFilaments();
    return () => {
      active = false;
    };
  }, []);

  const availableColors = useMemo(() => {
    return filaments.filter((f) => f.material_code === materialCode);
  }, [filaments, materialCode]);

  useEffect(() => {
    if (
      availableColors.length > 0 &&
      !availableColors.some((c) => c.color_name === colorName)
    ) {
      setColorName(availableColors[0].color_name);
    }
  }, [availableColors, colorName]);

  useEffect(() => {
    if (!selectedFile) {
      setUploadedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setUploadedPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const selectedCustomerName =
    customers.find((c) => c.id === customerId)?.name ?? "Pilih pelanggan";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const parsed = orderFormSchema.safeParse({
      customer_id: customerId,
      material_code: materialCode,
      color_name: colorName,
      quantity: Number(quantity),
      post_processing: postProcessing,
      deadline_local: deadlineLocal,
      notes: notes.trim() || undefined,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    const deadlineDate = wibLocalToUtcDate(parsed.data.deadline_local);
    if (Number.isNaN(deadlineDate.getTime())) {
      setFieldErrors({ deadline_local: "Format tanggal deadline tidak valid." });
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      let modelFileId: string | null = null;

      if (inputMode === "sculta" && generatedModel) {
        modelFileId = generatedModel.file_id;
      } else if (inputMode === "upload" && selectedFile) {
        const formData = new FormData();
        formData.append("file", selectedFile);

        const uploadRes = await fetch("/api/files", {
          method: "POST",
          body: formData,
        });
        const uploadData = (await uploadRes.json()) as {
          file_id?: string;
          error?: { message?: string };
        };

        if (!uploadRes.ok || !uploadData.file_id) {
          throw new Error(
            uploadData.error?.message ?? "Gagal mengunggah file model 3D."
          );
        }
        modelFileId = uploadData.file_id;
      } else if (generatedModel) {
        modelFileId = generatedModel.file_id;
      } else if (selectedFile) {
        const formData = new FormData();
        formData.append("file", selectedFile);

        const uploadRes = await fetch("/api/files", {
          method: "POST",
          body: formData,
        });
        const uploadData = (await uploadRes.json()) as {
          file_id?: string;
          error?: { message?: string };
        };

        if (!uploadRes.ok || !uploadData.file_id) {
          throw new Error(
            uploadData.error?.message ?? "Gagal mengunggah file model 3D."
          );
        }
        modelFileId = uploadData.file_id;
      }

      const orderRes = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_id: parsed.data.customer_id,
          model_file_id: modelFileId,
          material_code: parsed.data.material_code,
          color_name: parsed.data.color_name,
          quantity: parsed.data.quantity,
          post_processing: parsed.data.post_processing,
          deadline: deadlineDate.toISOString(),
          notes: parsed.data.notes ?? null,
        }),
      });

      const orderData = (await orderRes.json()) as {
        id?: string;
        order_code?: string;
        error?: { message?: string };
      };

      if (!orderRes.ok || !orderData.id) {
        throw new Error(orderData.error?.message ?? "Gagal membuat pesanan.");
      }

      toast.success(`Pesanan ${orderData.order_code ?? ""} berhasil dibuat.`);
      router.push(`/orders/${orderData.id}`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan.";
      setSubmitError(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="mx-auto max-w-2xl bg-white">
      <CardHeader>
        <CardTitle>Buat Pesanan 3D Printing Baru</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="customer">Pelanggan</Label>
            <Select
              value={customerId}
              onValueChange={(val) => {
                if (val) setCustomerId(val);
              }}
            >
              <SelectTrigger id="customer" className="w-full">
                <SelectValue>{selectedCustomerName}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldErrors.customer_id && (
              <p className="text-xs text-red-600">{fieldErrors.customer_id}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label>Model 3D (Unggah File atau Generate AI dari Teks/Gambar)</Label>
            <Tabs
              value={inputMode}
              onValueChange={(val) => {
                if (val === "upload" || val === "sculta") {
                  setInputMode(val);
                }
              }}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="upload">
                  Unggah File (.stl / .obj)
                </TabsTrigger>
                <TabsTrigger value="sculta">
                  Teks / Gambar → 3D (Sculta AI)
                </TabsTrigger>
              </TabsList>
              <TabsContent value="upload" className="space-y-3 pt-2">
                <FileUploader
                  file={selectedFile}
                  onFileSelect={(f) => {
                    setSelectedFile(f);
                    if (f) setGeneratedModel(null);
                  }}
                />
                {selectedFile && uploadedPreviewUrl && (
                  <Model3DViewer
                    url={uploadedPreviewUrl}
                    format={
                      selectedFile.name.toLowerCase().endsWith(".obj")
                        ? "obj"
                        : "stl"
                    }
                    heightClassName="h-64"
                  />
                )}
              </TabsContent>
              <TabsContent value="sculta" className="pt-2">
                <ScultaModelGenerator
                  generated={generatedModel}
                  onGenerated={(model, promptUsed) => {
                    setGeneratedModel(model);
                    setSelectedFile(null);
                    if (!notes.trim() && promptUsed) {
                      setNotes(promptUsed);
                    }
                  }}
                  onClear={() => setGeneratedModel(null)}
                />
              </TabsContent>
            </Tabs>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="material">Material</Label>
              <Select
                value={materialCode}
                onValueChange={(val) => {
                  if (val) {
                    setMaterialCode(val as FilamentOption["material_code"]);
                  }
                }}
              >
                <SelectTrigger id="material" className="w-full">
                  <SelectValue>{MATERIAL_LABELS[materialCode]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(
                    Object.keys(
                      MATERIAL_LABELS
                    ) as FilamentOption["material_code"][]
                  ).map((code) => (
                    <SelectItem key={code} value={code}>
                      {MATERIAL_LABELS[code]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldErrors.material_code && (
                <p className="text-xs text-red-600">
                  {fieldErrors.material_code}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="color">Warna</Label>
              {availableColors.length > 0 ? (
                <Select
                  value={colorName}
                  onValueChange={(val) => {
                    if (val) setColorName(val);
                  }}
                >
                  <SelectTrigger id="color" className="w-full">
                    <SelectValue>{colorName || "Pilih warna"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {availableColors.map((f) => (
                      <SelectItem key={f.id} value={f.color_name}>
                        {f.color_name} ({f.brand} • sisa {f.available_grams} g)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="color"
                  value={colorName}
                  onChange={(e) => setColorName(e.target.value)}
                  placeholder="Contoh: Putih"
                />
              )}
              {fieldErrors.color_name && (
                <p className="text-xs text-red-600">{fieldErrors.color_name}</p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="quantity">Jumlah (pcs)</Label>
              <Input
                id="quantity"
                type="number"
                min={1}
                max={500}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
              {fieldErrors.quantity && (
                <p className="text-xs text-red-600">{fieldErrors.quantity}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="post-processing">Post-Processing</Label>
              <Select
                value={postProcessing}
                onValueChange={(val) => {
                  if (val) setPostProcessing(val);
                }}
              >
                <SelectTrigger id="post-processing" className="w-full">
                  <SelectValue>
                    {POST_PROCESSING_LABELS[postProcessing] ?? postProcessing}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(POST_PROCESSING_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="deadline">Deadline Selesai (Waktu WIB)</Label>
            <Input
              id="deadline"
              type="datetime-local"
              value={deadlineLocal}
              onChange={(e) => setDeadlineLocal(e.target.value)}
            />
            {fieldErrors.deadline_local && (
              <p className="text-xs text-red-600">
                {fieldErrors.deadline_local}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notes">Catatan Tambahan (Opsional)</Label>
            <Textarea
              id="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Mohon permukaan rapi tanpa stringing, toleransi lubang 0.2 mm."
            />
            {fieldErrors.notes && (
              <p className="text-xs text-red-600">{fieldErrors.notes}</p>
            )}
          </div>

          {submitError && (
            <div
              className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              role="alert"
            >
              {submitError}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push("/")}
              disabled={isSubmitting}
            >
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              {isSubmitting ? "Menyimpan..." : "Simpan Pesanan"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
