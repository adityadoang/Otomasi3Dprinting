import { describe, expect, it } from "vitest";
import { currentUnit, printProgress } from "@/lib/utils/progress";

const START = "2026-12-18T01:00:00.000Z";
const minutesLater = (minutes: number) =>
  Date.parse(START) + minutes * 60_000;

describe("printProgress", () => {
  it("mengikuti waktu berjalan", () => {
    expect(printProgress(START, 200, minutesLater(50))).toBe(25);
  });

  it("tidak pernah 100% sebelum penjual menutup cetakannya", () => {
    expect(printProgress(START, 200, minutesLater(999))).toBe(99);
  });

  it("tidak minus kalau waktunya belum mulai", () => {
    expect(printProgress(START, 200, minutesLater(-10))).toBe(0);
  });
});

describe("currentUnit", () => {
  it("menyebut buah yang sedang dikerjakan", () => {
    expect(currentUnit(0, 3)).toBe(1);
    expect(currentUnit(50, 3)).toBe(2);
    expect(currentUnit(99, 3)).toBe(3);
  });
});
