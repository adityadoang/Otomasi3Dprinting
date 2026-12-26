"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Box,
  Calculator,
  Loader2,
  Minus,
  Palette,
  Plus,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { ChoiceCards } from "@/components/shared/ChoiceCards";
import { Spool } from "@/components/shared/Spool";
import {
  Fact,
  FormError,
  PageHeader,
  Panel,
  pillPrimary,
  Row,
} from "@/components/shared/ui";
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
import { uploadModelFile } from "@/lib/client/upload-model";
import type { ReadyPrinter } from "@/lib/printers/service";
import { cn } from "@/lib/utils";
import { FINISHING_LABEL, MATERIAL_LABEL } from "@/lib/utils/labels";
import {
  formatWibDay,
  utcDateToWibLocalInput,
  wibLocalToUtcDate,
} from "@/lib/utils/time";
import { FileUploader } from "./FileUploader";
import { Model3DViewer, type ViewerModelFormat } from "./Model3DViewer";
import {
  ScultaModelGenerator,
  type GeneratedModelInfo,
} from "./ScultaModelGenerator";

export type CustomerOption = {
  id: string;
  name: string;
  contact: string;
};

export type FilamentOption = {
  material_code: string;
  color_name: string;
  color_hex: string;
  in_stock: boolean;
  printable: boolean;
};

const MATERIALS = [
  { code: "PLA", note: "Kaku dan rapi" },
  { code: "PETG", note: "Lebih ulet" },
  { code: "ABS", note: "Tahan panas" },
  { code: "RESIN_STD", note: "Detail halus" },
];

const FINISHINGS = [
  { code: "NONE", note: "Langsung dari mesin" },
  { code: "BASIC_SANDING", note: "Permukaan halus" },
  { code: "PAINTING", note: "Diamplas lalu dicat" },
  { code: "ASSEMBLY", note: "Disatukan penjual" },
];

const NEXT_STEPS = [
  {
    icon: Calculator,
    title: "Agen AI menghitung",
    text: "Berat filamen, lama cetak, jadwal, dan harga maksimal",
  },
  {
    icon: ShieldCheck,
    title: "Penjual memeriksa",
    text: "Tagihan baru dikirim setelah disetujui",
  },
  {
    icon: Wallet,
    title: "Kamu membayar",
    text: "DP 50% atau lunas, lalu pesanan masuk antrean",
  },
];

/** Pilihan untuk warna yang tidak ada di stok; agen mencari yang terdekat. */
const OTHER_COLOR = "__lain";

const orderFormSchema = z.object({
  customer_id: z.string().uuid("Pilih pemesannya dulu."),
  material_code: z.enum(["PLA", "PETG", "ABS", "RESIN_STD"], {
    message: "Pilih bahan cetaknya.",
  }),
  color_name: z
    .string()
    .trim()
    .min(1, "Pilih atau tulis warna yang kamu inginkan.")
    .max(50, "Nama warna maksimal 50 karakter."),
  quantity: z
    .number({ message: "Jumlah harus berupa angka." })
    .int("Jumlah harus bilangan bulat.")
    .min(1, "Jumlah paling sedikit 1 buah.")
    .max(500, "Jumlah paling banyak 500 buah."),
  post_processing: z.enum([
    "NONE",
    "BASIC_SANDING",
    "PAINTING",
    "ASSEMBLY",
  ]),
  deadline_local: z.string().min(1, "Isi kapan kamu membutuhkannya."),
  notes: z.string().max(2000, "Catatan maksimal 2000 karakter.").optional(),
});

function Section({
  number,
  title,
  aside,
  children,
}: {
  number: number;
  title: string;
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <Panel className="sm:p-8">
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span
          aria-hidden
          className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-200 text-sm font-semibold"
        >
          {number}
        </span>
        <h2 className="flex-1 text-xl font-semibold tracking-tight">{title}</h2>
        {aside && <p className="text-xs text-ink-soft">{aside}</p>}
      </div>
      <div className="space-y-6">{children}</div>
    </Panel>
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="text-xs font-medium text-red-700">
      {message}
    </p>
  ) : null;
}

export function OrderForm({
  customers,
  filaments,
  readyPrinters,
  email,
  isSeller,
}: {
  customers: CustomerOption[];
  filaments: FilamentOption[];
  readyPrinters: ReadyPrinter[];
  email: string;
  isSeller: boolean;
}) {
  const router = useRouter();
  const visibleMaterials = isSeller
    ? MATERIALS
    : MATERIALS.filter(({ code }) =>
        filaments.some((f) => f.material_code === code && f.printable)
      );
  const [inputMode, setInputMode] = useState<"upload" | "sculta">("upload");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(
    null
  );
  const [generatedModel, setGeneratedModel] =
    useState<GeneratedModelInfo | null>(null);
  const [customerId, setCustomerId] = useState<string>(customers[0]?.id ?? "");
  const [materialCode, setMaterialCode] = useState(
    visibleMaterials[0]?.code ?? "PLA"
  );
  const [chosenColor, setColorName] = useState("Putih");
  const [customColor, setCustomColor] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [postProcessing, setPostProcessing] = useState<string>("NONE");
  const [deadlineLocal, setDeadlineLocal] = useState<string>(() => {
    const threeDaysAhead = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    return utcDateToWibLocalInput(threeDaysAhead);
  });
  const [notes, setNotes] = useState<string>("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const locked = isSubmitting || isRedirecting;

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const colors = filaments.filter((f) => f.material_code === materialCode);
  const inStock = colors.filter((f) => f.in_stock);
  const wantsOther = chosenColor === OTHER_COLOR && inStock.length > 0;
  const filament = wantsOther
    ? undefined
    : (inStock.find((f) => f.color_name === chosenColor) ?? inStock[0]);
  const colorName = wantsOther
    ? customColor.trim()
    : (filament?.color_name ?? "");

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

  const customer = customers.find((c) => c.id === customerId);
  // Model dari AI dipakai selama tab-nya terbuka atau tidak ada unggahan.
  const generatedInUse =
    inputMode === "sculta" || !selectedFile ? generatedModel : null;
  const preview: {
    name: string;
    url: string;
    format: ViewerModelFormat;
  } | null = generatedInUse
    ? {
        name: generatedInUse.original_name,
        url: generatedInUse.glb_url || generatedInUse.stl_url,
        format: generatedInUse.glb_url ? "glb" : "stl",
      }
    : selectedFile && uploadedPreviewUrl
      ? {
          name: selectedFile.name,
          url: uploadedPreviewUrl,
          format: selectedFile.name.toLowerCase().endsWith(".obj")
            ? "obj"
            : "stl",
        }
      : null;

  function changeQuantity(by: number) {
    setQuantity((prev) =>
      String(Math.min(500, Math.max(1, (Number(prev) || 1) + by)))
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (locked) return;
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
      setSubmitError("Masih ada isian yang perlu diperbaiki.");
      return;
    }

    if (!generatedInUse && !selectedFile && !parsed.data.notes) {
      setFieldErrors({
        notes: "Unggah file 3D, atau tulis benda yang ingin dicetak di sini.",
      });
      setSubmitError("Masih ada isian yang perlu diperbaiki.");
      return;
    }

    const deadlineDate = wibLocalToUtcDate(parsed.data.deadline_local);
    if (Number.isNaN(deadlineDate.getTime())) {
      setFieldErrors({ deadline_local: "Tanggalnya tidak valid." });
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      let modelFileId: string | null = null;
      if (generatedInUse) {
        modelFileId = generatedInUse.file_id;
      } else if (selectedFile) {
        modelFileId = await uploadModelFile(selectedFile);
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

      setIsRedirecting(true);
      toast.success(`Pesanan ${orderData.order_code ?? ""} berhasil dibuat.`);
      const target = `/orders/${orderData.id}`;
      router.replace(target);
      redirectTimerRef.current = setTimeout(() => {
        window.location.assign(target);
      }, 1500);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan.";
      setSubmitError(message);
      toast.error(message);
      setIsSubmitting(false);
    }
  }

  const stepButton =
    "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-200 transition-colors hover:bg-neutral-300";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <PageHeader
        title={isSeller ? "Buat pesanan" : "Pesan cetakan"}
        description="Tiga bagian, semuanya bisa diubah sebelum dikirim"
      />
      <fieldset
        disabled={locked}
        className={cn(
          "m-0 min-w-0 border-0 p-0",
          locked && "pointer-events-none opacity-65"
        )}
      >
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] xl:gap-8">
        <div className="min-w-0 space-y-4">
          <Section
            number={1}
            title="Data pemesan"
            aside={isSeller ? undefined : "Diisi dari akunmu"}
          >
            {isSeller ? (
              <div className="space-y-2">
                <Label htmlFor="customer">Pesanan atas nama</Label>
                <Select
                  value={customerId}
                  onValueChange={(val) => {
                    if (val) setCustomerId(val);
                  }}
                >
                  <SelectTrigger id="customer" className="w-full">
                    <SelectValue>{customer?.name ?? "Pilih pemesan"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <dl className="grid gap-4 sm:grid-cols-3">
                <Fact label="Nama pemesan">{customer?.name}</Fact>
                <Fact label="Nomor WhatsApp">{customer?.contact}</Fact>
                <Fact label="Email">{email}</Fact>
              </dl>
            )}
            <FieldError message={fieldErrors.customer_id} />
          </Section>

          <Section number={2} title="File 3D">
            <Tabs
              value={inputMode}
              onValueChange={(val) => {
                if (val === "upload" || val === "sculta") {
                  setInputMode(val);
                }
              }}
            >
              <TabsList className="mb-2 w-full sm:w-fit">
                <TabsTrigger value="upload" className="px-5">
                  Unggah file
                </TabsTrigger>
                <TabsTrigger value="sculta" className="px-5">
                  Belum punya file
                </TabsTrigger>
              </TabsList>
              <TabsContent value="upload">
                <FileUploader
                  file={selectedFile}
                  onFileSelect={(file) => {
                    setSelectedFile(file);
                    if (file) setGeneratedModel(null);
                  }}
                />
              </TabsContent>
              <TabsContent value="sculta">
                <ScultaModelGenerator
                  generated={generatedModel}
                  isSeller={isSeller}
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
          </Section>

          <Section number={3} title="Detail cetakan">
            {visibleMaterials.length > 0 ? (
              <ChoiceCards
                legend="Bahan"
                name="material"
                value={materialCode}
                onChange={setMaterialCode}
                choices={visibleMaterials.map(({ code, note }) => {
                  const options = filaments.filter(
                    (f) => f.material_code === code
                  );
                  const printable = options.some((f) => f.printable);
                  return {
                    value: code,
                    label: MATERIAL_LABEL[code],
                    note:
                      options.length === 0
                        ? "Belum tersedia"
                        : printable
                          ? note
                          : "Tidak siap",
                    disabled: !printable,
                  };
                })}
              />
            ) : (
              <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
                Belum ada mesin berstatus Ready saat ini. Silakan coba lagi
                nanti.
              </p>
            )}
            {!isSeller && readyPrinters.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Mesin siap cetak (Ready)</p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {readyPrinters.map((printer) => (
                    <li
                      key={printer.id}
                      className="rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs"
                    >
                      <p className="font-semibold text-neutral-900">
                        {printer.name}
                      </p>
                      <p className="mt-0.5 text-neutral-600">
                        {printer.build_volume_mm} mm •{" "}
                        {printer.supported_materials
                          .map((m) => MATERIAL_LABEL[m])
                          .join(", ")}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {colors.length > 0 && (
              <ChoiceCards
                legend={`Warna ${MATERIAL_LABEL[materialCode]}`}
                name="color"
                value={wantsOther ? OTHER_COLOR : colorName}
                onChange={setColorName}
                choices={[
                  ...colors.map((option) => ({
                  value: option.color_name,
                  label: option.color_name,
                  note: option.in_stock ? undefined : "Stok habis",
                  disabled: !option.in_stock,
                  image: (
                    <Spool
                      material={option.material_code}
                      colorName={option.color_name}
                      colorHex={option.color_hex}
                      size={80}
                    />
                  ),
                })),
                  ...(inStock.length > 0
                    ? [
                        {
                          value: OTHER_COLOR,
                          label: "Warna lain",
                          note: "Tulis sendiri",
                          image: (
                            <span className="flex h-20 w-20 items-center justify-center rounded-full border border-dashed border-neutral-400">
                              <Palette
                                className="h-6 w-6"
                                strokeWidth={1.5}
                                aria-hidden
                              />
                            </span>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            )}
            {wantsOther && (
              <div className="space-y-2">
                <Label htmlFor="custom-color">Warna yang kamu inginkan</Label>
                <Input
                  id="custom-color"
                  maxLength={50}
                  value={customColor}
                  onChange={(event) => setCustomColor(event.target.value)}
                  placeholder="Misalnya biru langit"
                />
                <p className="text-xs text-ink-soft">
                  Agen AI memilih warna terdekat dari stok. Kamu melihat
                  hasilnya sebelum membayar.
                </p>
              </div>
            )}
            <FieldError message={fieldErrors.color_name} />
            <ChoiceCards
              legend="Finishing"
              name="finishing"
              value={postProcessing}
              onChange={setPostProcessing}
              choices={FINISHINGS.map(({ code, note }) => ({
                value: code,
                label: FINISHING_LABEL[code],
                note,
              }))}
            />
            <div className="grid gap-x-4 gap-y-6 sm:grid-cols-[12rem_1fr]">
              <div className="space-y-2">
                <Label htmlFor="quantity">Jumlah</Label>
                <div className="flex h-12 items-center gap-1 rounded-full border border-neutral-300 px-1">
                  <button
                    type="button"
                    onClick={() => changeQuantity(-1)}
                    aria-label="Kurangi jumlah"
                    className={stepButton}
                  >
                    <Minus className="h-4 w-4" aria-hidden />
                  </button>
                  <input
                    id="quantity"
                    inputMode="numeric"
                    value={quantity}
                    onChange={(event) =>
                      setQuantity(event.target.value.replace(/\D/g, ""))
                    }
                    className="w-full min-w-0 flex-1 rounded-md bg-transparent text-center font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                  <button
                    type="button"
                    onClick={() => changeQuantity(1)}
                    aria-label="Tambah jumlah"
                    className={stepButton}
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                <FieldError message={fieldErrors.quantity} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="deadline">Dibutuhkan paling lambat (WIB)</Label>
                <Input
                  id="deadline"
                  type="datetime-local"
                  value={deadlineLocal}
                  onChange={(event) => setDeadlineLocal(event.target.value)}
                />
                <FieldError message={fieldErrors.deadline_local} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">
                {isSeller ? "Catatan" : "Catatan untuk penjual"}
              </Label>
              <Textarea
                id="notes"
                rows={3}
                maxLength={2000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Misalnya dipakai di luar ruangan atau menahan beban. Agen memakainya untuk menyarankan bahan."
              />
              <FieldError message={fieldErrors.notes} />
            </div>
          </Section>
        </div>

        <Panel className="p-2 sm:p-2 lg:sticky lg:top-4">
          {preview ? (
            <Model3DViewer
              url={preview.url}
              format={preview.format}
              color={filament?.color_hex}
              heightClassName="h-64"
            />
          ) : (
            <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-xl bg-neutral-100 text-sm text-neutral-600">
              <Box className="h-6 w-6" strokeWidth={1.5} aria-hidden />
              Modelmu muncul di sini
            </div>
          )}
          <div className="p-4">
            <h2 className="mb-2 font-semibold">Ringkasan pesanan</h2>
            <dl>
              <Row label="File">
                <span className="break-all">
                  {preview?.name ?? "Belum dipilih"}
                </span>
              </Row>
              <Row label="Bahan">
                {MATERIAL_LABEL[materialCode]} {colorName}
              </Row>
              <Row label="Jumlah">{quantity || "0"} buah</Row>
              <Row label="Finishing">{FINISHING_LABEL[postProcessing]}</Row>
              <Row label="Dibutuhkan">
                {deadlineLocal
                  ? formatWibDay(wibLocalToUtcDate(deadlineLocal))
                  : "Belum diisi"}
              </Row>
            </dl>
            {!isSeller && (
              <div className="mt-4 border-t pt-5">
                <h2 className="mb-4 font-semibold">Setelah dikirim</h2>
                <ol className="space-y-4">
                  {NEXT_STEPS.map(({ icon: Icon, title, text }) => (
                    <li key={title} className="flex gap-3">
                      <Icon
                        className="mt-0.5 h-[18px] w-[18px] shrink-0"
                        strokeWidth={1.5}
                        aria-hidden
                      />
                      <div>
                        <p className="text-sm font-medium">{title}</p>
                        <p className="text-xs text-ink-soft">{text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div className="mt-5 space-y-3">
              <FormError message={submitError} />
              <button
                type="submit"
                disabled={locked}
                className={cn(pillPrimary, "min-h-12 w-full")}
              >
                {locked && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                )}
                {isRedirecting
                  ? "Membuka detail pesanan..."
                  : isSubmitting
                    ? "Mengirim..."
                    : isSeller
                      ? "Simpan pesanan"
                      : "Kirim pesanan"}
              </button>
              {!isSeller && (
                <p className="text-center text-xs text-ink-soft">
                  Belum ada biaya sampai kamu menyetujui harganya
                </p>
              )}
            </div>
          </div>
        </Panel>
      </div>
      </fieldset>
    </form>
  );
}
