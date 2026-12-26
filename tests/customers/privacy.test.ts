import { afterEach, describe, expect, it, vi } from "vitest";
import { forSeller, refundForSeller } from "@/lib/customers/privacy";

const registered = {
  id: "1",
  name: "Budi Santoso",
  contact: "+62 812-3456-7890",
  is_synthetic: false,
};

describe("forSeller", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("menyamarkan pendaftar asli di mode demo", () => {
    vi.stubEnv("DEMO_MODE_ENABLED", "true");
    expect(forSeller(registered)).toEqual({
      ...registered,
      name: "Budi S.",
      contact: "6281 •••• 90",
    });
  });

  it("menutup penuh nomor yang terlalu pendek", () => {
    vi.stubEnv("DEMO_MODE_ENABLED", "true");
    expect(forSeller({ ...registered, contact: "08123" }).contact).toBe(
      "Disamarkan",
    );
  });

  it("membiarkan data contoh dan toko sungguhan apa adanya", () => {
    vi.stubEnv("DEMO_MODE_ENABLED", "true");
    const sample = { ...registered, is_synthetic: true };
    expect(forSeller(sample)).toEqual(sample);
    vi.stubEnv("DEMO_MODE_ENABLED", "false");
    expect(forSeller(registered)).toEqual(registered);
  });
});

describe("refundForSeller", () => {
  afterEach(() => vi.unstubAllEnvs());
  const refund = {
    bank_name: "BCA",
    account_no: "1234567890",
    holder_name: "Budi Santoso",
  };

  it("menyamarkan rekening pendaftar asli hanya di mode demo", () => {
    vi.stubEnv("DEMO_MODE_ENABLED", "true");
    expect(refundForSeller(refund, registered)).toEqual({
      bank_name: "BCA",
      account_no: "•••• 7890",
      holder_name: "Budi S.",
    });
    expect(refundForSeller(refund, { is_synthetic: true })).toEqual(refund);
    vi.stubEnv("DEMO_MODE_ENABLED", "false");
    expect(refundForSeller(refund, registered)).toEqual(refund);
  });
});
