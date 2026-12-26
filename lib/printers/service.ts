import { MaterialCode, PrinterStatus } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";

const materialEnum = z.enum(["PLA", "PETG", "ABS", "RESIN_STD"]);
const printerStatusEnum = z.enum(["ACTIVE", "MAINTENANCE", "OFFLINE"]);

export const createPrinterSchema = z.object({
  name: z.string().trim().min(1, "Nama mesin wajib diisi.").max(100),
  brand: z.string().trim().min(1, "Merek wajib diisi.").max(50),
  model: z.string().trim().min(1, "Model wajib diisi.").max(100),
  status: printerStatusEnum.default("ACTIVE"),
  supported_materials: z
    .array(materialEnum)
    .min(1, "Pilih minimal satu bahan yang didukung."),
  power_watt: z
    .number()
    .int("Daya harus bilangan bulat.")
    .min(10, "Daya minimal 10 watt.")
    .max(5000, "Daya maksimal 5000 watt."),
  build_volume_mm: z
    .string()
    .trim()
    .max(50)
    .regex(
      /^\d+(\.\d+)?\s*[x×]\s*\d+(\.\d+)?\s*[x×]\s*\d+(\.\d+)?$/i,
      "Tulis area cetak sebagai tiga angka, misalnya 256x256x256."
    )
    .refine(
      (value) => value.split(/[x×]/i).every((side) => Number(side) >= 10),
      "Tiap sisi area cetak minimal 10 mm."
    ),
});

export const updatePrinterSchema = createPrinterSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  "Tidak ada perubahan yang dikirim."
);

export type CreatePrinterInput = z.infer<typeof createPrinterSchema>;
export type UpdatePrinterInput = z.infer<typeof updatePrinterSchema>;

export async function listAllPrinters() {
  const rows = await db.printer.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: {
          schedules: true,
          quotations: true,
        },
      },
    },
  });

  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    model: p.model,
    status: p.status,
    supported_materials: p.supported_materials,
    power_watt: p.power_watt,
    build_volume_mm: p.build_volume_mm,
    in_use_count: p._count.schedules + p._count.quotations,
  }));
}

export type ManagedPrinter = Awaited<ReturnType<typeof listAllPrinters>>[number];

export async function listReadyPrinters() {
  return db.printer.findMany({
    where: { status: PrinterStatus.ACTIVE },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      brand: true,
      model: true,
      supported_materials: true,
      build_volume_mm: true,
    },
  });
}

export type ReadyPrinter = Awaited<ReturnType<typeof listReadyPrinters>>[number];

export async function createPrinter(input: CreatePrinterInput) {
  const uniqueMaterials = Array.from(
    new Set(input.supported_materials)
  ) as MaterialCode[];

  return db.printer.create({
    data: {
      name: input.name,
      brand: input.brand,
      model: input.model,
      status: input.status as PrinterStatus,
      supported_materials: uniqueMaterials,
      power_watt: input.power_watt,
      build_volume_mm: input.build_volume_mm,
    },
  });
}

export async function updatePrinter(id: string, input: UpdatePrinterInput) {
  const existing = await db.printer.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Mesin tidak ditemukan.", 404);
  }

  return db.printer.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.brand !== undefined ? { brand: input.brand } : {}),
      ...(input.model !== undefined ? { model: input.model } : {}),
      ...(input.status !== undefined
        ? { status: input.status as PrinterStatus }
        : {}),
      ...(input.supported_materials !== undefined
        ? {
            supported_materials: Array.from(
              new Set(input.supported_materials)
            ) as MaterialCode[],
          }
        : {}),
      ...(input.power_watt !== undefined
        ? { power_watt: input.power_watt }
        : {}),
      ...(input.build_volume_mm !== undefined
        ? { build_volume_mm: input.build_volume_mm }
        : {}),
    },
  });
}

export async function deletePrinter(id: string) {
  const existing = await db.printer.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          schedules: true,
          quotations: true,
        },
      },
    },
  });
  if (!existing) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Mesin tidak ditemukan.", 404);
  }
  if (existing._count.schedules > 0 || existing._count.quotations > 0) {
    throw new AppError(
      ERROR_CODES.INVALID_STATE,
      "Mesin sudah pernah dipakai pesanan. Ubah statusnya menjadi Rusak agar tidak tampil di pembeli.",
      409
    );
  }
  await db.printer.delete({ where: { id } });
}
