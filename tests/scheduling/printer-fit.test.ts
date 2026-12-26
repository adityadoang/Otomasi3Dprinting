import { describe, expect, it } from "vitest";
import { fitsPrinter, modelBox } from "@/lib/printers/fit";

describe("fitsPrinter", () => {
  it("menerima model yang muat setelah dibaringkan", () => {
    expect(fitsPrinter({ x: 100, y: 70, z: 160 }, "129x80x165")).toBe(true);
    expect(fitsPrinter({ x: 160, y: 100, z: 70 }, "129x80x165")).toBe(true);
  });

  it("menolak model yang salah satu sisinya terlalu panjang", () => {
    expect(fitsPrinter({ x: 300, y: 10, z: 10 }, "256x256x256")).toBe(false);
    expect(fitsPrinter({ x: 100, y: 100, z: 100 }, "129x80x165")).toBe(false);
  });

  it("tidak memblokir saat ukurannya belum diketahui", () => {
    expect(fitsPrinter(null, "256x256x256")).toBe(true);
    expect(fitsPrinter({ x: 900, y: 9, z: 9 }, "tidak diketahui")).toBe(true);
    expect(modelBox({ volume_cm3: 8 })).toBeNull();
  });
});
