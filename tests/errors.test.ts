import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";

afterEach(() => vi.restoreAllMocks());

describe("Pesan galat API", () => {
  it("tidak mengirim detail galat server", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { status, body } = toErrorResponse(
      new Error("Invalid `db.order.findMany()` invocation di C:\\app\\lib\\db.ts")
    );
    expect(status).toBe(500);
    expect(body.error.message).not.toMatch(/invocation|db\.ts/);
    expect(log).toHaveBeenCalledOnce();
  });

  it("JSON rusak dijawab 400", () => {
    let caught: unknown;
    try {
      JSON.parse("{rusak");
    } catch (err: unknown) {
      caught = err;
    }
    const { status, body } = toErrorResponse(caught);
    expect(status).toBe(400);
    expect(body.error.message).toBe("Data yang dikirim tidak valid.");
  });

  it("pesan AppError tetap sampai ke pengguna", () => {
    const { status, body } = toErrorResponse(
      new AppError(ERROR_CODES.NOT_FOUND, "Pesanan tidak ditemukan.", 404)
    );
    expect([status, body.error.message]).toEqual([
      404,
      "Pesanan tidak ditemukan.",
    ]);
  });
});
