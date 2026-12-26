import { describe, expect, it } from "vitest";
import {
  localizeTimes,
  plainAgentText,
  readableAgentText,
} from "@/lib/utils/agent-text";
import { formatWibDateTime, toWibIso } from "@/lib/utils/time";

const time = new Date("2026-12-27T02:00:00.000Z");
const wib = formatWibDateTime(time);

describe("teks agen", () => {
  it("mengubah semua bentuk jam menjadi WIB yang sama", () => {
    expect(toWibIso(time)).toBe("2026-12-27T09:00:00+07:00");
    for (const text of [
      time.toISOString(),
      toWibIso(time),
      "2026-12-27T02:00Z",
      "2026-12-27 02:00 UTC",
    ]) {
      expect(localizeTimes(`Mulai ${text}.`)).toBe(`Mulai ${wib}.`);
    }
  });

  it("mengganti nama tool dengan nama langkah", () => {
    expect(readableAgentText("Lanjut ke find_available_printer_slot")).toBe(
      'Lanjut ke "mencari jadwal mesin"'
    );
  });

  it("menghapus tanda Markdown dari ringkasan", () => {
    expect(plainAgentText("## Hasil\n- **PLA** cukup\n- `Biru` dipilih")).toBe(
      "Hasil PLA cukup Biru dipilih"
    );
  });
});
