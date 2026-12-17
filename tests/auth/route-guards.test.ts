import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const apiDir = path.resolve(process.cwd(), "app/api");
const PUBLIC_ROUTES = [
  "auth/login/route.ts",
  "auth/logout/route.ts",
  "auth/register/route.ts",
  // Dipanggil server Midtrans; statusnya selalu diverifikasi ulang ke Midtrans.
  "payments/midtrans/notification/route.ts",
];
const SELLER_ROUTES = [
  "agent-runs/[runId]/route.ts",
  "agent-runs/[runId]/stream/route.ts",
  "demo/reset/route.ts",
  "demo/run-scenario/route.ts",
  "filaments/[id]/restock/route.ts",
  "llm/status/route.ts",
  "orders/[id]/agent-runs/route.ts",
  "orders/[id]/production/route.ts",
  "printers/[id]/route.ts",
  "printers/route.ts",
  "quotations/[id]/approve/route.ts",
  "quotations/[id]/reject/route.ts",
  "quotations/[id]/route.ts",
  "settings/pricing/route.ts",
];

const routes = fs
  .readdirSync(apiDir, { recursive: true })
  .map((entry) => String(entry).replace(/\\/g, "/"))
  .filter((entry) => entry.endsWith("route.ts"));

describe("Penjaga akses API", () => {
  it.each(routes.filter((r) => !PUBLIC_ROUTES.includes(r)))(
    "%s memeriksa login di setiap handler",
    (route) => {
      const source = fs.readFileSync(path.join(apiDir, route), "utf8");
      const guard = SELLER_ROUTES.includes(route)
        ? /await requireSeller\(\)/
        : /await require(User|Seller)\(\)/;
      const handlers = source
        .split(/export async function (?=GET|POST|PATCH|PUT|DELETE)/)
        .slice(1);
      expect(handlers.length).toBeGreaterThan(0);
      for (const handler of handlers) {
        expect(handler).toMatch(guard);
      }
    }
  );

  it("menambah filamen hanya untuk penjual", () => {
    const source = fs.readFileSync(
      path.join(apiDir, "filaments/route.ts"),
      "utf8"
    );
    expect(source.split("function POST")[1]).toMatch(/await requireSeller\(\)/);
  });

  it("reset demo tidak bisa dipicu lewat GET", () => {
    const source = fs.readFileSync(
      path.join(apiDir, "demo/reset/route.ts"),
      "utf8"
    );
    expect(source).not.toMatch(/function GET/);
  });
});
