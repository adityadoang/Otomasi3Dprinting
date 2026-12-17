const DAY_MS = 24 * 60 * 60 * 1000;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Jam tertentu (WIB) pada hari ke-N dari sekarang; N negatif berarti lampau. */
export function wibDaysFromNow(
  days: number,
  hour: number,
  minute = 0,
  now = Date.now()
): Date {
  const wibMidnight =
    Math.floor((now + WIB_OFFSET_MS) / DAY_MS) * DAY_MS - WIB_OFFSET_MS;
  return new Date(
    wibMidnight + days * DAY_MS + (hour * 60 + minute) * 60 * 1000
  );
}
