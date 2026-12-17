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
