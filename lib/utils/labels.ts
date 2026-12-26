export const MATERIAL_LABEL: Record<string, string> = {
  PLA: "PLA",
  PETG: "PETG",
  ABS: "ABS",
  RESIN_STD: "Resin",
};

export const TOOL_TITLE: Record<string, string> = {
  generate_3d_model_with_sculta: "Membuat model 3D",
  parse_3d_model_metadata: "Membaca file model",
  recommend_filament_material: "Menilai kecocokan bahan",
  calculate_print_estimate: "Menghitung berat dan waktu",
  check_filament_inventory: "Memeriksa stok filamen",
  find_available_printer_slot: "Mencari jadwal mesin",
  calculate_printing_cost: "Menghitung biaya",
  create_pending_quotation: "Menyusun penawaran",
};

export const FINISHING_LABEL: Record<string, string> = {
  NONE: "Tanpa finishing",
  BASIC_SANDING: "Amplas",
  PAINTING: "Cat",
  ASSEMBLY: "Rakit",
};

export const PAYMENT_LABEL: Record<string, string> = {
  DOWN_PAYMENT: "DP 50%",
  FULL: "Pembayaran penuh",
  BALANCE: "Sisa tagihan",
};

export const PRINTER_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Ready",
  MAINTENANCE: "Sedang diperbaiki",
  OFFLINE: "Rusak",
};

export function formatGrams(grams: number): string {
  return `${grams.toLocaleString("id-ID", { maximumFractionDigits: 1 })} g`;
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return [hours && `${hours} jam`, (rest || !hours) && `${rest} menit`]
    .filter(Boolean)
    .join(" ");
}

/** Penjelasan status untuk pembeli. */
export const BUYER_STATUS_TEXT: Record<string, string> = {
  DRAFT: "Pesananmu sudah masuk. Penjual akan segera menghitungnya.",
  PROCESSING: "Agen AI sedang menghitung berat, waktu cetak, dan harganya.",
  AWAITING_APPROVAL: "Hitungan agen sedang diperiksa penjual.",
  AWAITING_PAYMENT: "Harganya sudah diperiksa penjual.",
  CONFIRMED: "Pembayaran diterima. Pesananmu masuk antrean cetak.",
  PRINTING: "Pesananmu sedang dicetak.",
  READY: "Cetakan sudah selesai.",
  COMPLETED: "Pesanan sudah diambil. Terima kasih.",
  NEEDS_REVISION: "Penjual sedang meninjau ulang hitungannya.",
  CANCELLED: "Pesanan ini dibatalkan.",
};
