import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("Human-in-the-Loop isolation boundary", () => {
  it("ensures no file in lib/agent/ imports from lib/critical-actions", () => {
    const agentDir = path.resolve(process.cwd(), "lib/agent");
    const files = collectTsFiles(agentDir);
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(content).not.toMatch(/critical-actions/);
      expect(content).not.toMatch(/lockPrinterSlot/);
      expect(content).not.toMatch(/reserveFilamentStock/);
      expect(content).not.toMatch(/markQuotationSentReady/);
      expect(content).not.toMatch(/approveQuotationTx/);
    }
  });
});
