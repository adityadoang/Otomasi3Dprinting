import { afterEach, describe, expect, it, vi } from "vitest";
import { forSeller } from "@/lib/customers/privacy";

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
