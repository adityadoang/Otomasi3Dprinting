import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

describe("Konfigurasi keamanan", () => {
  it("memasang header keamanan di semua halaman", async () => {
    const [rule] = await nextConfig.headers!();
    const headers = new Map(rule.headers.map((h) => [h.key, h.value]));
    expect(rule.source).toBe("/:path*");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    const csp = headers.get("Content-Security-Policy")!;
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("mengalihkan /uploads/ ke jalur yang memeriksa login", async () => {
    const redirects = await nextConfig.redirects!();
    expect(redirects).toContainEqual({
      source: "/uploads/:name",
      destination: "/api/files/:name",
      permanent: false,
    });
  });
});
