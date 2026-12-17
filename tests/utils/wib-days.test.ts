import { describe, expect, it } from "vitest";
import { isRunAbandoned } from "@/lib/agent/start-order-agent";
import { wibDaysFromNow } from "@/lib/utils/wib-days";

describe("Kesiapan demo", () => {
  it("menghitung tanggal WIB relatif, termasuk saat UTC masih hari sebelumnya", () => {
    const now = Date.parse("2027-01-07T01:00:00+07:00");
    expect(wibDaysFromNow(5, 17, 0, now).toISOString()).toBe(
      new Date("2027-01-12T17:00:00+07:00").toISOString()
    );
    expect(wibDaysFromNow(-1, 14, 30, now).toISOString()).toBe(
      new Date("2027-01-06T14:30:00+07:00").toISOString()
    );
  });

  it("mengizinkan run diulang hanya bila run terakhir sudah mati", () => {
    const now = Date.now();
    const ago = (minutes: number) => new Date(now - minutes * 60_000);
    expect(isRunAbandoned(undefined, now)).toBe(true);
    expect(isRunAbandoned({ status: "FAILED", started_at: ago(1) }, now)).toBe(true);
    expect(isRunAbandoned({ status: "RUNNING", started_at: ago(1) }, now)).toBe(false);
    expect(isRunAbandoned({ status: "RUNNING", started_at: ago(10) }, now)).toBe(true);
  });
});
