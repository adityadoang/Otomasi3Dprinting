/** Status sebelum tagihan dikirim; di sini kelayakan pesanan masih dinilai. */
export const REJECTABLE_STATUSES: readonly string[] = [
  "DRAFT",
  "PROCESSING",
  "AWAITING_APPROVAL",
  "NEEDS_REVISION",
];

/** Pembeli bisa membatalkan sendiri selama belum membayar. */
export const BUYER_CANCELLABLE_STATUSES: readonly string[] = [
  ...REJECTABLE_STATUSES,
  "AWAITING_PAYMENT",
];

/** Penjual bisa membatalkan sampai cetakan selesai; uang pembeli dikembalikan. */
export const SELLER_CANCELLABLE_STATUSES: readonly string[] = [
  ...BUYER_CANCELLABLE_STATUSES,
  "CONFIRMED",
  "PRINTING",
];
