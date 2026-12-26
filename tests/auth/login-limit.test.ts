import { describe, expect, it } from "vitest";
import { countLoginAttempt } from "@/lib/auth/login-limit";
import { getClientIp } from "@/lib/rate-limit";

const EMAIL = "uji@printflow.test";

describe("Batas percobaan masuk", () => {
  it("percobaan keenam ditolak, akun lain di jaringan sama tetap bisa masuk", () => {
    for (let i = 0; i < 5; i++) {
      countLoginAttempt(EMAIL, "1.1.1.1");
    }
    expect(() => countLoginAttempt(EMAIL, "1.1.1.1")).toThrow(
      /Terlalu banyak percobaan/
    );
    expect(() => countLoginAttempt("lain@printflow.test", "1.1.1.1")).not.toThrow();
    expect(() => countLoginAttempt(EMAIL, "2.2.2.2")).not.toThrow();
  });

  it("masuk yang berhasil menghapus hitungan", () => {
    for (let i = 0; i < 8; i++) {
      countLoginAttempt("lancar@printflow.test", "3.3.3.3")();
    }
  });

  it("berganti-ganti IP tetap dibatasi per akun", () => {
    expect(() => {
      for (let i = 0; i < 31; i++) {
        countLoginAttempt("target@printflow.test", `10.0.0.${i}`);
      }
    }).toThrow(/Terlalu banyak percobaan/);
  });

  it("tidak percaya entri x-forwarded-for yang dikarang pengirim", () => {
    const ip = (headers: Record<string, string>) =>
      getClientIp(new Request("http://localhost", { headers }));
    expect(ip({ "x-forwarded-for": "9.9.9.9, 1.2.3.4" })).toBe("1.2.3.4");
    expect(
      ip({ "cf-connecting-ip": "5.6.7.8", "x-forwarded-for": "9.9.9.9" })
    ).toBe("5.6.7.8");
  });
});
