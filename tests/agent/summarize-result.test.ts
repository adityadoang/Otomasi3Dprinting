import { describe, expect, it } from "vitest";
import { summarizeToolResult } from "@/lib/agent/summarize-result";

describe("summarizeToolResult", () => {
  it("menampilkan angka hasil tool", () => {
    expect(
      summarizeToolResult("parse_3d_model_metadata", {
        volume_cm3: 160.6,
        is_watertight: true,
      })
    ).toBe("160,6 cm³, mesh tertutup rapat");
    expect(
      summarizeToolResult("calculate_print_estimate", {
        filament_grams_total: 127.5,
        print_minutes_total: 404,
      })
    ).toBe("127,5 g, 6 jam 44 menit");
  });

  it("menyebut alasan saat mesin tidak ditemukan atau tool gagal", () => {
    expect(
      summarizeToolResult("find_available_printer_slot", {
        found: false,
        candidate_slots: [],
        reason_if_not_found: "Tidak ada mesin aktif.",
      })
    ).toBe("Tidak ada mesin aktif.");
    expect(
      summarizeToolResult("check_filament_inventory", {
        error: { code: "DB_UNAVAILABLE", message: "Database tidak terjangkau." },
      })
    ).toBe("Database tidak terjangkau.");
  });

  it("tidak gagal pada hasil yang tidak dikenal", () => {
    expect(summarizeToolResult("parse_3d_model_metadata", null)).toBe(
      "Hasil diterima"
    );
  });
});
