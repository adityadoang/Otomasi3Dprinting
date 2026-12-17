import {
  AgentRunStatus,
  MaterialCode,
  OrderStatus,
  PostProcessing,
  PrismaClient,
  PrinterStatus,
  QuotationStatus,
} from "@prisma/client";

export async function resetDemoData(prisma: PrismaClient): Promise<void> {
  await prisma.agentExecutionLog.deleteMany();
  await prisma.machineSchedule.deleteMany();
  await prisma.quotation.deleteMany();
  await prisma.agentRun.deleteMany();
  await prisma.order.deleteMany();
  await prisma.modelFile.deleteMany();
  await prisma.customer.deleteMany();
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
        key: "machine_depreciation_idr_per_hour",
        value: "3000",
        description: "Depresiasi mesin per jam",
      },
      {
        key: "failure_buffer_percent",
        value: "5",
        description: "Cadangan kegagalan cetak",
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
        time_factor_min_per_gram: 0.45,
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
        time_factor_min_per_gram: 0.45,
        setup_overhead_min: 10,
      },
      {
        material_code: MaterialCode.PLA,
        brand: "eSUN",
        color_name: "Merah",
        color_hex: "#D32F2F",
        stock_grams: 500,
        reserved_grams: 0,
        price_per_spool_idr: 165000,
        density_g_cm3: 1.24,
        time_factor_min_per_gram: 0.45,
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
        time_factor_min_per_gram: 0.55,
        setup_overhead_min: 12,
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
        time_factor_min_per_gram: 0.6,
        setup_overhead_min: 12,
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
        time_factor_min_per_gram: 0.9,
        setup_overhead_min: 15,
      },
    ],
  });

  const customers = await prisma.customer.createManyAndReturn({
    data: [
      {
        name: "Dewi Lestari (Sintetis)",
        contact: "dewi.synthetic@example.test",
        is_synthetic: true,
      },
      {
        name: "Bayu Saputra (Sintetis)",
        contact: "bayu.synthetic@example.test",
        is_synthetic: true,
      },
      {
        name: "Komunitas Robotik Sintetis",
        contact: "robotik.synthetic@example.test",
        is_synthetic: true,
      },
    ],
  });

  const files = await prisma.modelFile.createManyAndReturn({
    data: [
      {
        original_name: "figur_naga_kecil.stl",
        storage_path: "/seed/models/figur_naga_kecil.stl",
        file_format: "stl_ascii",
        size_bytes: 412000,
        geometry_metadata: {
          triangle_count: 8420,
          volume_cm3: 38.6,
          bounding_box_mm: { x: 42, y: 30, z: 55 },
          is_watertight: true,
        },
      },
      {
        original_name: "gantungan_nama.obj",
        storage_path: "/seed/models/gantungan_nama.obj",
        file_format: "obj",
        size_bytes: 185000,
        geometry_metadata: {
          triangle_count: 2140,
          volume_cm3: 12.4,
          bounding_box_mm: { x: 80, y: 30, z: 3 },
          is_watertight: true,
        },
      },
      {
        original_name: "prototipe_casing.stl",
        storage_path: "/seed/models/prototipe_casing.stl",
        file_format: "stl_binary",
        size_bytes: 2150000,
        geometry_metadata: {
          triangle_count: 43010,
          volume_cm3: 141.2,
          bounding_box_mm: { x: 110, y: 75, z: 40 },
          is_watertight: false,
        },
      },
    ],
  });

  const orderA = await prisma.order.create({
    data: {
      order_code: "ORD-2026-0001",
      customer_id: customers[0].id,
      model_file_id: files[0].id,
      material_code: MaterialCode.PLA,
      color_name: "Merah",
      quantity: 5,
      post_processing: PostProcessing.BASIC_SANDING,
      deadline: new Date("2026-12-28T10:00:00+07:00"),
      status: OrderStatus.COMPLETED,
    },
  });

  const orderB = await prisma.order.create({
    data: {
      order_code: "ORD-2026-0002",
      customer_id: customers[1].id,
      model_file_id: files[1].id,
      material_code: MaterialCode.PLA,
      color_name: "Putih",
      quantity: 20,
      post_processing: PostProcessing.NONE,
      deadline: new Date("2026-12-22T17:00:00+07:00"),
      status: OrderStatus.AWAITING_APPROVAL,
    },
  });

  await prisma.order.create({
    data: {
      order_code: "ORD-2026-0003",
      customer_id: customers[2].id,
      model_file_id: files[2].id,
      material_code: MaterialCode.PETG,
      color_name: "Transparan",
      quantity: 3,
      post_processing: PostProcessing.PAINTING,
      deadline: new Date("2027-01-10T12:00:00+07:00"),
      status: OrderStatus.DRAFT,
    },
  });

  await prisma.order.create({
    data: {
      order_code: "ORD-2026-0004",
      customer_id: customers[0].id,
      material_code: MaterialCode.RESIN_STD,
      color_name: "Abu-abu",
      quantity: 10,
      post_processing: PostProcessing.NONE,
      deadline: new Date("2026-12-30T12:00:00+07:00"),
      notes: "Miniatur tabletop, mohon detail tinggi.",
      status: OrderStatus.PROCESSING,
    },
  });

  const bambuA1 = await prisma.printer.findFirstOrThrow({
    where: { name: "Bambu A1 #1" },
  });
  const bambuP1S = await prisma.printer.findFirstOrThrow({
    where: { name: "Bambu P1S #2" },
  });

  const runA = await prisma.agentRun.create({
    data: {
      order_id: orderA.id,
      status: AgentRunStatus.COMPLETED,
      model_name: "gemini-2.0-flash",
      total_tokens: 6210,
      started_at: new Date("2026-12-10T09:00:00+07:00"),
      finished_at: new Date("2026-12-10T09:00:48+07:00"),
    },
  });

  const quotA = await prisma.quotation.create({
    data: {
      quotation_code: "QT-2026-0001",
      order_id: orderA.id,
      agent_run_id: runA.id,
      printer_id: bambuA1.id,
      status: QuotationStatus.SENT_READY,
      material_code: MaterialCode.PLA,
      color_name: "Merah",
      quantity: 5,
      filament_grams_total: 48.6,
      print_minutes_total: 310,
      proposed_start: new Date("2026-12-11T08:00:00+07:00"),
      proposed_end: new Date("2026-12-11T13:10:00+07:00"),
      hpp_idr: 62500,
      rounded_price_idr: 96500,
      margin_percent: 40,
      reasoning_summary:
        "Stok PLA merah mencukupi dengan cadangan 10%. Mesin Bambu A1 #1 tersedia pada slot pagi sebelum deadline.",
      approved_by: "Rina",
      approved_at: new Date("2026-12-10T09:15:00+07:00"),
    },
  });

  await prisma.machineSchedule.create({
    data: {
      printer_id: bambuA1.id,
      order_id: orderA.id,
      quotation_id: quotA.id,
      starts_at: new Date("2026-12-11T08:00:00+07:00"),
      ends_at: new Date("2026-12-11T13:10:00+07:00"),
      status: "RESERVED",
    },
  });

  const runB = await prisma.agentRun.create({
    data: {
      order_id: orderB.id,
      status: AgentRunStatus.AWAITING_APPROVAL,
      model_name: "gemini-2.0-flash",
      total_tokens: 5480,
      started_at: new Date("2026-12-15T14:00:00+07:00"),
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
      filament_grams_total: 186.4,
      print_minutes_total: 1420,
      proposed_start: new Date("2026-12-16T09:00:00+07:00"),
      proposed_end: new Date("2026-12-17T08:40:00+07:00"),
      hpp_idr: 412000,
      rounded_price_idr: 615000,
      margin_percent: 40,
      reasoning_summary:
        "Stok PLA putih (1000 g) cukup untuk kebutuhan 186,4 g dengan cadangan. Bambu P1S #2 dijadwalkan mulai besok pagi dan selesai sebelum deadline 22 Desember.",
    },
  });
}
