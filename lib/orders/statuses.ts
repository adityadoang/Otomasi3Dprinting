/** Status sebelum tagihan dikirim; hanya di sini pesanan bisa ditolak. */
export const REJECTABLE_STATUSES: readonly string[] = [
  "DRAFT",
  "PROCESSING",
  "AWAITING_APPROVAL",
  "NEEDS_REVISION",
];
