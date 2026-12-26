import {
  AgentRunStatus,
  MaterialCode,
  OrderStatus,
  PostProcessing,
  Prisma,
  PrismaClient,
  PrinterStatus,
  QuotationStatus,
} from "@prisma/client";
import { DEFAULT_GOOGLE_MODEL } from "@/lib/agent/config";
import { hashPassword } from "@/lib/auth/password";
import { measureModel } from "@/lib/files/upload-file";
import { computeQuote } from "@/lib/quotations/compute-quote";
import { readByStoragePath } from "@/lib/storage";
import { addMinutes } from "@/lib/utils/time";
import { wibDaysFromNow } from "@/lib/utils/wib-days";

export const DEMO_SELLER_EMAIL = "penjual@printflow.test";
export const DEMO_BUYER_EMAIL = "pembeli@printflow.test";

const SEED_MODELS = [
  "figur_naga_kecil.stl",
  "gantungan_nama.obj",
  "prototipe_casing.stl",
  "pot_spiral.stl",
];

/** Geometri diukur dari file aslinya supaya data contoh tidak bisa melenceng. */
async function loadSeedModel(name: string) {
  const storage_path = `/seed/models/${name}`;
  const data = await readByStoragePath(storage_path);
  if (!data) {
    throw new Error(`File model contoh ${name} tidak ditemukan.`);
  }
  const geometry = measureModel(data, name.endsWith(".obj") ? ".obj" : ".stl");
  return {
    original_name: name,
    storage_path,
    file_format: geometry.format,
    size_bytes: data.byteLength,
    geometry_metadata: geometry as unknown as Prisma.InputJsonValue,
  };
}

/**
 * Akun demo hanya dibuat bila DEMO_ACCOUNT_PASSWORD diisi, supaya tidak ada
 * kata sandi bawaan yang diam-diam aktif di server publik.
 */
async function upsertDemoAccounts(
  prisma: PrismaClient,
  buyerCustomerId: string
): Promise<boolean> {
  const password = process.env.DEMO_ACCOUNT_PASSWORD?.trim();
  if (!password) {
    return false;
  }
  const password_hash = await hashPassword(password);
  await prisma.user.upsert({
    where: { email: DEMO_SELLER_EMAIL },
    create: {
      name: "Rina",
      email: DEMO_SELLER_EMAIL,
      role: "SELLER",
      password_hash,
    },
    update: { password_hash },
  });
  await prisma.user.upsert({
    where: { email: DEMO_BUYER_EMAIL },
    create: {
      name: "Dewi Lestari",
      email: DEMO_BUYER_EMAIL,
      role: "BUYER",
      customer_id: buyerCustomerId,
      password_hash,
    },
    update: { password_hash, customer_id: buyerCustomerId },
  });
  return true;
}

export async function resetDemoData(
  prisma: PrismaClient
): Promise<{ demoAccountsReady: boolean }> {
  // Dibaca lebih dulu supaya data lama tidak terhapus bila file contoh hilang.
  const seedModels = await Promise.all(SEED_MODELS.map(loadSeedModel));

  await prisma.payment.deleteMany();
  await prisma.refund.deleteMany();
  await prisma.agentExecutionLog.deleteMany();
  await prisma.machineSchedule.deleteMany();
  await prisma.quotation.deleteMany();
  await prisma.agentRun.deleteMany();
  await prisma.order.deleteMany();
  await prisma.modelFile.deleteMany();
  // Akun yang mendaftar sendiri tetap bisa dipakai setelah reset.
  await prisma.customer.deleteMany({
    where: { OR: [{ user: null }, { user: { email: DEMO_BUYER_EMAIL } }] },
  });
  await prisma.filament.deleteMany();
  await prisma.printer.deleteMany();
  await prisma.appSetting.deleteMany();

  await prisma.appSetting.createMany({
    data: [
      {
        key: "electricity_tariff_idr_per_kwh",
        value: "1444.70",
        description: "Tarif listrik per kWh (rumah tangga)",
      },
      {
        key: "electricity_ceiling_idr_per_hour",
        value: "500",
        description: "Listrik tertinggi per jam, termasuk pemanasan",
      },
      {
        key: "machine_depreciation_idr_per_hour",
        value: "3000",
        description: "Depresiasi mesin per jam",
      },
      {
        key: "machine_ceiling_idr_per_hour",
        value: "4000",
        description: "Biaya mesin tertinggi per jam",
      },
      {
        key: "setup_fee_idr",
        value: "5000",
        description: "Biaya persiapan operator per pesanan",
      },
      {
        key: "setup_fee_ceiling_idr",
        value: "7500",
        description: "Biaya persiapan tertinggi per pesanan",
      },
      {
        key: "failure_buffer_percent",
        value: "5",
        description: "Cadangan kegagalan cetak",
      },
      {
        key: "failure_buffer_ceiling_percent",
        value: "10",
        description: "Cadangan kegagalan cetak tertinggi",
      },
      {
        key: "minimum_order_idr",
        value: "15000",
        description: "Harga minimum per pesanan",
      },
      {
        key: "price_rounding_idr",
        value: "500",
        description: "Kelipatan pembulatan harga",
      },
      {
        key: "default_margin_percent",
        value: "40",
        description: "Margin default",
      },
      {
        key: "price_reserve_percent",
        value: "15",
        description: "Cadangan berat dan waktu untuk harga maksimal",
      },
      {
        key: "post_processing_basic_sanding_idr",
        value: "5000",
        description: "Biaya finishing amplas",
      },
      {
        key: "post_processing_painting_idr",
        value: "15000",
        description: "Biaya finishing cat",
      },
      {
        key: "post_processing_assembly_idr",
        value: "10000",
        description: "Biaya finishing rakit",
      },
    ],
  });

  await prisma.printer.createMany({
    data: [
      {
        name: "Bambu A1 #1",
        brand: "Bambu Lab",
        model: "A1",
        status: PrinterStatus.ACTIVE,
        supported_materials: [MaterialCode.PLA, MaterialCode.PETG],
        power_watt: 150,
        build_volume_mm: "256x256x256",
      },
      {
        name: "Bambu P1S #2",
        brand: "Bambu Lab",
        model: "P1S",
        status: PrinterStatus.ACTIVE,
        supported_materials: [MaterialCode.PLA, MaterialCode.PETG, MaterialCode.ABS],
        power_watt: 200,
        build_volume_mm: "256x256x256",
      },
      {
        name: "Ender-3 V3 #3",
        brand: "Creality",
        model: "Ender-3 V3 SE",
        status: PrinterStatus.ACTIVE,
        supported_materials: [MaterialCode.PLA],
        power_watt: 120,
        build_volume_mm: "220x220x250",
      },
      {
        name: "Elegoo Mars 3",
        brand: "Elegoo",
        model: "Mars 3",
        status: PrinterStatus.MAINTENANCE,
        supported_materials: [MaterialCode.RESIN_STD],
        power_watt: 60,
        build_volume_mm: "129x80x165",
      },
    ],
  });

  await prisma.filament.createMany({
    data: [
      {
        material_code: MaterialCode.PLA,
        brand: "Polymaker",
        color_name: "Hitam",
        color_hex: "#111111",
        stock_grams: 3000,
        reserved_grams: 0,
        price_per_spool_idr: 185000,
        density_g_cm3: 1.24,
        time_factor_min_per_gram: 3,
        setup_overhead_min: 10,
      },
      {
        material_code: MaterialCode.PLA,
        brand: "Polymaker",
        color_name: "Putih",
        color_hex: "#F5F5F5",
        stock_grams: 1000,
        reserved_grams: 0,
        price_per_spool_idr: 185000,
        density_g_cm3: 1.24,
        time_factor_min_per_gram: 3,
        setup_overhead_min: 10,
      },
      {
        material_code: MaterialCode.PLA,
        brand: "eSUN",
        color_name: "Merah",
        color_hex: "#D32F2F",
        stock_grams: 320,
        reserved_grams: 0,
        price_per_spool_idr: 165000,
        density_g_cm3: 1.24,
        time_factor_min_per_gram: 3,
        setup_overhead_min: 10,
      },
      {
        material_code: MaterialCode.PLA,
        brand: "eSUN",
        color_name: "Oranye",
        color_hex: "#F26B21",
        stock_grams: 1000,
        reserved_grams: 0,
        price_per_spool_idr: 165000,
        density_g_cm3: 1.24,
        time_factor_min_per_gram: 3,
        setup_overhead_min: 10,
      },
      {
        material_code: MaterialCode.PLA,
        brand: "eSUN",
        color_name: "Biru",
        color_hex: "#1590E0",
        stock_grams: 1000,
        reserved_grams: 0,
        price_per_spool_idr: 165000,
        density_g_cm3: 1.24,
        time_factor_min_per_gram: 3,
        setup_overhead_min: 10,
      },
      {
        material_code: MaterialCode.PETG,
        brand: "Polymaker",
        color_name: "Transparan",
        color_hex: "#E0F7FA",
        stock_grams: 2000,
        reserved_grams: 0,
        price_per_spool_idr: 205000,
        density_g_cm3: 1.27,
        time_factor_min_per_gram: 3,
        setup_overhead_min: 10,
      },
      {
        material_code: MaterialCode.ABS,
        brand: "eSUN",
        color_name: "Abu-abu",
        color_hex: "#9E9E9E",
        stock_grams: 1000,
        reserved_grams: 0,
        price_per_spool_idr: 175000,
        density_g_cm3: 1.04,
        time_factor_min_per_gram: 3,
        setup_overhead_min: 10,
      },
      {
        material_code: MaterialCode.RESIN_STD,
        brand: "Elegoo",
        color_name: "Abu-abu",
        color_hex: "#757575",
        stock_grams: 800,
        reserved_grams: 0,
        price_per_spool_idr: 320000,
        density_g_cm3: 1.1,
        time_factor_min_per_gram: 3,
        setup_overhead_min: 10,
      },
    ],
  });

  const customers = await prisma.customer.createManyAndReturn({
    data: [
      {
        name: "Dewi Lestari (Sintetis)",
        contact: "0812 0000 0001",
        is_synthetic: true,
      },
      {
        name: "Bayu Saputra (Sintetis)",
        contact: "0812 0000 0002",
        is_synthetic: true,
      },
      {
        name: "Komunitas Robotik Sintetis",
        contact: "0812 0000 0003",
        is_synthetic: true,
      },
    ],
  });

  const files = await prisma.modelFile.createManyAndReturn({
    data: seedModels,
  });

  const orderA = await prisma.order.create({
    data: {
      order_code: "ORD-2026-0001",
      created_at: wibDaysFromNow(-2, 8, 50),
      customer_id: customers[0].id,
      model_file_id: files[0].id,
      material_code: MaterialCode.PLA,
      color_name: "Merah",
      quantity: 5,
      post_processing: PostProcessing.BASIC_SANDING,
      deadline: wibDaysFromNow(2, 10),
      status: OrderStatus.READY,
    },
  });

  const orderB = await prisma.order.create({
    data: {
      order_code: "ORD-2026-0002",
      created_at: wibDaysFromNow(-1, 13, 48),
      customer_id: customers[1].id,
      model_file_id: files[1].id,
      material_code: MaterialCode.PLA,
      color_name: "Putih",
      quantity: 20,
      post_processing: PostProcessing.NONE,
      deadline: wibDaysFromNow(5, 17),
      status: OrderStatus.AWAITING_APPROVAL,
    },
  });

  await prisma.order.create({
    data: {
      order_code: "ORD-2026-0003",
      created_at: wibDaysFromNow(-1, 16, 5),
      customer_id: customers[2].id,
      model_file_id: files[2].id,
      material_code: MaterialCode.PETG,
      color_name: "Transparan",
      quantity: 3,
      post_processing: PostProcessing.PAINTING,
      deadline: wibDaysFromNow(30, 12),
      status: OrderStatus.DRAFT,
    },
  });

  await prisma.order.create({
    data: {
      order_code: "ORD-2026-0004",
      created_at: wibDaysFromNow(-2, 13, 20),
      customer_id: customers[0].id,
      material_code: MaterialCode.RESIN_STD,
      color_name: "Abu-abu",
      quantity: 10,
      post_processing: PostProcessing.NONE,
      deadline: wibDaysFromNow(30, 12),
      notes: "Miniatur tabletop, mohon detail tinggi.",
      status: OrderStatus.DRAFT,
    },
  });

  const orderPot = await prisma.order.create({
    data: {
      order_code: "ORD-2026-0005",
      created_at: wibDaysFromNow(-1, 9, 12),
      customer_id: customers[0].id,
      model_file_id: files[3].id,
      material_code: MaterialCode.PLA,
      color_name: "Oranye",
      quantity: 2,
      post_processing: PostProcessing.NONE,
      deadline: wibDaysFromNow(7, 17),
      notes: "Tolong sambungan lapisannya di sisi belakang pot",
      status: OrderStatus.AWAITING_PAYMENT,
    },
  });

  const orderPrinting = await prisma.order.create({
    data: {
      order_code: "ORD-2026-0006",
      created_at: wibDaysFromNow(-2, 10, 30),
      customer_id: customers[0].id,
      model_file_id: files[3].id,
      material_code: MaterialCode.PLA,
      color_name: "Hitam",
      quantity: 12,
      post_processing: PostProcessing.NONE,
      deadline: wibDaysFromNow(4, 17),
      status: OrderStatus.PRINTING,
    },
  });

  const bambuA1 = await prisma.printer.findFirstOrThrow({
    where: { name: "Bambu A1 #1" },
  });
  const ender = await prisma.printer.findFirstOrThrow({
    where: { name: "Ender-3 V3 #3" },
  });
  const bambuP1S = await prisma.printer.findFirstOrThrow({
    where: { name: "Bambu P1S #2" },
  });

  const defaultPrint = { infill_percent: 20, wall_loops: 2 };
  const quoteA = await computeQuote(
    { ...orderA, geometry_metadata: files[0].geometry_metadata },
    { ...defaultPrint, color_name: orderA.color_name }
  );
  const quoteB = await computeQuote(
    { ...orderB, geometry_metadata: files[1].geometry_metadata },
    { ...defaultPrint, color_name: orderB.color_name }
  );
  const quotePot = await computeQuote(
    { ...orderPot, geometry_metadata: files[3].geometry_metadata },
    { ...defaultPrint, color_name: orderPot.color_name }
  );
  const quotePrinting = await computeQuote(
    { ...orderPrinting, geometry_metadata: files[3].geometry_metadata },
    { ...defaultPrint, color_name: orderPrinting.color_name }
  );
  const startA = wibDaysFromNow(-1, 8);
  const endA = addMinutes(startA, quoteA.print_minutes_total);
  // Cetakan panjang yang sudah berjalan 14 jam, supaya kemajuannya terlihat.
  const startPrinting = new Date(
    Math.max(endA.getTime(), addMinutes(new Date(), -14 * 60).getTime())
  );
  const endPrinting = addMinutes(
    startPrinting,
    quotePrinting.max_print_minutes
  );
  const startB = wibDaysFromNow(1, 9);
  const startPot = wibDaysFromNow(1, 8);

  const runA = await prisma.agentRun.create({
    data: {
      order_id: orderA.id,
      status: AgentRunStatus.COMPLETED,
      model_name: DEFAULT_GOOGLE_MODEL,
      total_tokens: 6210,
      started_at: wibDaysFromNow(-2, 9),
      finished_at: wibDaysFromNow(-2, 9, 1),
    },
  });

  const quotA = await prisma.quotation.create({
    data: {
      quotation_code: "QT-2026-0001",
      order_id: orderA.id,
      agent_run_id: runA.id,
      printer_id: ender.id,
      status: QuotationStatus.SENT_READY,
      material_code: MaterialCode.PLA,
      color_name: "Merah",
      quantity: 5,
      ...quoteA,
      proposed_start: startA,
      proposed_end: addMinutes(startA, quoteA.max_print_minutes),
      final_filament_grams: quoteA.filament_grams_total,
      final_print_minutes: quoteA.print_minutes_total,
      final_price_idr: quoteA.rounded_price_idr,
      reasoning_summary:
        "Stok PLA merah mencukupi dengan cadangan 10%. Mesin Ender-3 V3 #3 tersedia pada slot pagi sebelum deadline.",
      approved_by: "Rina",
      approved_at: wibDaysFromNow(-2, 9, 15),
    },
  });

  await prisma.machineSchedule.create({
    data: {
      printer_id: ender.id,
      order_id: orderA.id,
      quotation_id: quotA.id,
      starts_at: startA,
      ends_at: endA,
      actual_start: startA,
      actual_end: endA,
      status: "DONE",
    },
  });

  await prisma.payment.create({
    data: {
      order_id: orderA.id,
      kind: "FULL",
      status: "PAID",
      amount_idr: quoteA.max_price_idr,
      provider: "simulation",
      provider_order_id: "ORD-2026-0001-contoh",
      method: "simulasi",
      expires_at: wibDaysFromNow(-2, 11),
      paid_at: wibDaysFromNow(-2, 10),
      created_at: wibDaysFromNow(-2, 9, 50),
    },
  });
  await prisma.refund.create({
    data: {
      order_id: orderA.id,
      amount_idr: quoteA.max_price_idr - quoteA.rounded_price_idr,
      created_at: endA,
    },
  });

  const runPot = await prisma.agentRun.create({
    data: {
      order_id: orderPot.id,
      status: AgentRunStatus.COMPLETED,
      model_name: DEFAULT_GOOGLE_MODEL,
      total_tokens: 5910,
      started_at: wibDaysFromNow(-1, 9, 12),
      finished_at: wibDaysFromNow(-1, 10, 41),
    },
  });
  await prisma.quotation.create({
    data: {
      quotation_code: "QT-2026-0003",
      order_id: orderPot.id,
      agent_run_id: runPot.id,
      printer_id: bambuA1.id,
      status: QuotationStatus.SENT_READY,
      material_code: MaterialCode.PLA,
      color_name: "Oranye",
      quantity: 2,
      ...quotePot,
      proposed_start: startPot,
      proposed_end: addMinutes(startPot, quotePot.max_print_minutes),
      reasoning_summary:
        "Stok PLA oranye cukup untuk dua pot beserta cadangannya. Bambu A1 #1 dipilih karena paling cepat kosong dan selesai jauh sebelum deadline.",
      approved_by: "Rina",
      approved_at: wibDaysFromNow(-1, 10, 41),
    },
  });

  const runB = await prisma.agentRun.create({
    data: {
      order_id: orderB.id,
      status: AgentRunStatus.AWAITING_APPROVAL,
      model_name: DEFAULT_GOOGLE_MODEL,
      total_tokens: 5480,
      started_at: wibDaysFromNow(-1, 14),
    },
  });

  await prisma.quotation.create({
    data: {
      quotation_code: "QT-2026-0002",
      order_id: orderB.id,
      agent_run_id: runB.id,
      printer_id: bambuP1S.id,
      status: QuotationStatus.PENDING_APPROVAL,
      material_code: MaterialCode.PLA,
      color_name: "Putih",
      quantity: 20,
      ...quoteB,
      proposed_start: startB,
      proposed_end: addMinutes(startB, quoteB.max_print_minutes),
      reasoning_summary:
        "Stok PLA putih cukup untuk 20 buah, termasuk cadangan 10%. Bambu P1S #2 dijadwalkan mulai besok pagi dan selesai sebelum deadline.",
    },
  });

  const runPrinting = await prisma.agentRun.create({
    data: {
      order_id: orderPrinting.id,
      status: AgentRunStatus.COMPLETED,
      model_name: DEFAULT_GOOGLE_MODEL,
      total_tokens: 6035,
      started_at: wibDaysFromNow(-2, 10, 31),
      finished_at: wibDaysFromNow(-2, 10, 32),
    },
  });
  const quotPrinting = await prisma.quotation.create({
    data: {
      quotation_code: "QT-2026-0004",
      order_id: orderPrinting.id,
      agent_run_id: runPrinting.id,
      printer_id: ender.id,
      status: QuotationStatus.SENT_READY,
      material_code: MaterialCode.PLA,
      color_name: "Hitam",
      quantity: 12,
      ...quotePrinting,
      proposed_start: startPrinting,
      proposed_end: endPrinting,
      reasoning_summary:
        "Stok PLA hitam cukup untuk dua belas pot beserta cadangannya. Ender-3 V3 #3 dipakai supaya dua mesin Bambu tetap kosong untuk pesanan yang lebih pendek.",
      approved_by: "Rina",
      approved_at: wibDaysFromNow(-2, 11),
    },
  });
  await prisma.payment.create({
    data: {
      order_id: orderPrinting.id,
      kind: "DOWN_PAYMENT",
      status: "PAID",
      amount_idr: Math.ceil(quotePrinting.max_price_idr / 2),
      provider: "simulation",
      provider_order_id: "ORD-2026-0006-contoh",
      method: "simulasi",
      expires_at: wibDaysFromNow(-2, 14),
      paid_at: wibDaysFromNow(-2, 13),
      created_at: wibDaysFromNow(-2, 12, 50),
    },
  });
  const blackPla = await prisma.filament.findFirstOrThrow({
    where: { material_code: MaterialCode.PLA, color_name: "Hitam" },
  });
  await prisma.machineSchedule.create({
    data: {
      printer_id: ender.id,
      filament_id: blackPla.id,
      reserved_grams: quotePrinting.max_filament_grams,
      order_id: orderPrinting.id,
      quotation_id: quotPrinting.id,
      starts_at: startPrinting,
      ends_at: endPrinting,
      seller_estimated_minutes: quotePrinting.print_minutes_total,
      actual_start: startPrinting,
      status: "PRINTING",
    },
  });
  await prisma.filament.update({
    where: { id: blackPla.id },
    data: { reserved_grams: quotePrinting.max_filament_grams },
  });

  const demoAccountsReady = await upsertDemoAccounts(prisma, customers[0].id);
  return { demoAccountsReady };
}
