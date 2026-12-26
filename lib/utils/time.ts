const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export function formatWibDateTime(dateInput: Date | string | null | undefined): string {
  if (!dateInput) {
    return "-";
  }
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return `${new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date)} WIB`;
}

/**
 * Converts a datetime-local string interpreted in WIB (UTC+7) to a UTC Date.
 * Example: "2026-12-22T17:00" -> 2026-12-22T10:00:00.000Z
 */
export function wibLocalToUtcDate(wibLocalValue: string): Date {
  const normalized = wibLocalValue.length === 16 ? `${wibLocalValue}:00` : wibLocalValue;
  return new Date(`${normalized}+07:00`);
}

/**
 * Formats a UTC Date or ISO string into "YYYY-MM-DDTHH:mm" in WIB for <input type="datetime-local">.
 */
export function utcDateToWibLocalInput(dateInput: Date | string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const wibDate = new Date(date.getTime() + WIB_OFFSET_MS);
  return wibDate.toISOString().slice(0, 16);
}

/** ISO berakhiran +07:00, supaya model AI membaca dan menulis jam WIB. */
export function toWibIso(date: Date): string {
  const wib = new Date(date.getTime() + WIB_OFFSET_MS);
  return `${wib.toISOString().slice(0, 19)}+07:00`;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

export function intervalsOverlap(
  startA: Date,
  endA: Date,
  startB: Date,
  endB: Date
): boolean {
  return startA < endB && endA > startB;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Nomor hari kalender WIB, untuk membandingkan tanggal. */
export function wibDayIndex(date: Date | string): number {
  return Math.floor((new Date(date).getTime() + WIB_OFFSET_MS) / DAY_MS);
}

/** "17 Des" */
export function formatWibDay(date: Date | string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
  }).format(new Date(date));
}

/** "17.35" */
export function formatWibTime(date: Date | string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(date));
}

/** "hari ini 17.35", "besok 08.00", atau "22 Des 17.00". Hanya untuk server. */
export function formatWibRelative(date: Date | string): string {
  const days = wibDayIndex(date) - wibDayIndex(new Date());
  const day =
    { [-1]: "kemarin", 0: "hari ini", 1: "besok" }[days] ?? formatWibDay(date);
  return `${day} ${formatWibTime(date)}`;
}

/** "Jumat, 18 Desember 2026" */
export function formatWibDate(date: Date | string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(date));
}

/** Tenggat dan jam mulai paling jauh satu tahun dari sekarang. */
export const MAX_AHEAD_MS = 365 * 24 * 60 * 60_000;
