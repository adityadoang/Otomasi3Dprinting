/** Berat dan waktu paling banyak yang dipakai untuk harga maksimal. */
export function withReserve(
  usage: { filament_grams_total: number; print_minutes_total: number },
  reservePercent: number
) {
  const percent = 100 + reservePercent;
  return {
    max_filament_grams:
      Math.round(usage.filament_grams_total * percent) / 100,
    max_print_minutes: Math.ceil((usage.print_minutes_total * percent) / 100),
  };
}
