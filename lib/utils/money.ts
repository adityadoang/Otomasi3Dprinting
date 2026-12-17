export function roundUpToMultiple(value: number, multiple: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  const safeMultiple = Number.isFinite(multiple) && multiple > 0 ? Math.round(multiple) : 1;
  return Math.ceil(value / safeMultiple) * safeMultiple;
}

export function formatIdr(amount: number): string {
  const integerAmount = Math.round(amount);
  const absFormatted = Math.abs(integerAmount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return integerAmount < 0 ? `-Rp${absFormatted}` : `Rp${absFormatted}`;
}
