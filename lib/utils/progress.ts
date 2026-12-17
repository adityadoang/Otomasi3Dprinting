/** Kemajuan cetak dari waktu berjalan. Tidak pernah 100% sebelum penjual menutupnya. */
export function printProgress(
  startedAt: Date | string,
  minutes: number,
  now = Date.now()
): number {
  const elapsed = (now - new Date(startedAt).getTime()) / 60_000;
  return Math.round(Math.min(0.99, Math.max(0, elapsed / minutes)) * 100);
}

/** Buah yang sedang dikerjakan bila dicetak satu per satu. */
export function currentUnit(percent: number, quantity: number): number {
  return Math.min(quantity, Math.floor((percent / 100) * quantity) + 1);
}
