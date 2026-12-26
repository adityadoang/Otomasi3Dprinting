import { describe, expect, it } from "vitest";
import {
  BUYER_PROGRESS_BUFFER_MINUTES,
  buyerProgressDuration,
  currentUnit,
  isPrintOverdue,
  printProgress,
} from "@/lib/utils/progress";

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

describe("isPrintOverdue", () => {
  it("baru benar setelah perkiraan waktunya habis", () => {
    expect(isPrintOverdue(START, 200, minutesLater(199))).toBe(false);
    expect(isPrintOverdue(START, 200, minutesLater(200))).toBe(true);
  });
});

describe("buyerProgressDuration", () => {
  it("mengembalikan null bila penjual belum mengisi durasi", () => {
    expect(buyerProgressDuration(null)).toBeNull();
    expect(buyerProgressDuration(undefined)).toBeNull();
    expect(buyerProgressDuration(0)).toBeNull();
  });

  it("menambah 60 menit (1 jam) di atas durasi penjual", () => {
    expect(BUYER_PROGRESS_BUFFER_MINUTES).toBe(60);
    expect(buyerProgressDuration(120)).toBe(180);
    expect(printProgress(START, buyerProgressDuration(120)!, minutesLater(90))).toBe(50);
  });
});

describe("currentUnit", () => {
  it("menyebut buah yang sedang dikerjakan", () => {
    expect(currentUnit(0, 3)).toBe(1);
    expect(currentUnit(50, 3)).toBe(2);
    expect(currentUnit(99, 3)).toBe(3);
  });
});
