import { TOOL_TITLE } from "./labels";
import { formatWibDateTime } from "./time";

const ISO_TIME =
  /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})/g;
const UTC_TIME = /(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::\d{2})? ?UTC/g;

/** Mengganti jam ISO dan UTC di dalam teks dengan jam WIB. */
export function localizeTimes(text: string): string {
  return text
    .replace(UTC_TIME, "$1T$2:00Z")
    .replace(ISO_TIME, (iso) => {
      const formatted = formatWibDateTime(iso);
      return formatted === "-" ? iso : formatted;
    });
}

/** Teks agen untuk penjual: jam WIB dan nama langkah, bukan nama tool. */
export function readableAgentText(text: string): string {
  return Object.entries(TOOL_TITLE).reduce(
    (result, [tool, title]) =>
      result.replaceAll(tool, `"${title.toLowerCase()}"`),
    localizeTimes(text)
  );
}

/** Versi satu paragraf tanpa tanda Markdown, untuk disimpan. */
export function plainAgentText(text: string): string {
  return readableAgentText(text)
    .replace(/^\s*(?:#{1,6}|[-*•]|\d+\.)\s+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
