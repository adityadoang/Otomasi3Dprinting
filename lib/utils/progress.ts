/** Tambahan waktu di tampilan pembeli di atas durasi yang diisi penjual. */
export const BUYER_PROGRESS_BUFFER_MINUTES = 60;

/** Durasi progress di tampilan pembeli; null bila penjual belum mengisi durasi. */
export function buyerProgressDuration(
  sellerMinutes: number | null | undefined
): number | null {
  return sellerMinutes != null && sellerMinutes > 0
    ? sellerMinutes + BUYER_PROGRESS_BUFFER_MINUTES
    : null;
}

/** Kemajuan cetak dari waktu berjalan. Tidak pernah 100% sebelum penjual menutupnya. */
export function printProgress(
  startedAt: Date | string,
  minutes: number,
  now = Date.now()
): number {
  const elapsed = (now - new Date(startedAt).getTime()) / 60_000;
  return Math.round(Math.min(0.99, Math.max(0, elapsed / minutes)) * 100);
}

/** Lewat dari perkiraan, tetapi penjual belum menutup cetakannya. */
export function isPrintOverdue(
  startedAt: Date | string,
  minutes: number,
  now = Date.now()
): boolean {
  return now >= new Date(startedAt).getTime() + minutes * 60_000;
}

/** Buah yang sedang dikerjakan bila dicetak satu per satu. */
export function currentUnit(percent: number, quantity: number): number {
  return Math.min(quantity, Math.floor((percent / 100) * quantity) + 1);
}
