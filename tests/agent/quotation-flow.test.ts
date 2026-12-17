import { describe, expect, it, vi } from "vitest";
import { resolveModel } from "@/lib/agent/config";
import { runAgent } from "@/lib/agent/orchestrator";
import { approveQuotationTx } from "@/lib/critical-actions/approve-quotation";
import { schedulePaidOrder } from "@/lib/critical-actions/schedule-order";
import { db } from "@/lib/db";
import { resetDemoData } from "@/lib/demo/seed-data";
import { AppError } from "@/lib/errors";

const LLM_ENV_KEYS = [
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "OPENAI_API_KEY",
  "CUSTOM_LLM_BASE_URL",
  "CUSTOM_LLM_API_KEY",
  "CUSTOM_LLM_MODEL",
] as const;

function withoutLlmEnv<T>(fn: () => T): T {
  const backup: Record<string, string | undefined> = {};
  for (const key of LLM_ENV_KEYS) {
    backup[key] = process.env[key];
    delete process.env[key];
  }
  try {
    return fn();
  } finally {
    for (const key of LLM_ENV_KEYS) {
      if (backup[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = backup[key];
      }
    }
  }
}

describe("Agent error handling & quotation approval flow", () => {
  it("throws a clear configuration error when AI API keys are missing", () => {
    withoutLlmEnv(() => {
      expect(() => resolveModel()).toThrow(
        /API key model AI belum dikonfigurasi/
      );
    });
  });

  it("marks agent_run FAILED cleanly when runAgent is called without API keys", async () => {
    const createLogSpy = vi
      .spyOn(db.agentExecutionLog, "create")
      .mockResolvedValue({} as never);
    const updateRunSpy = vi
      .spyOn(db.agentRun, "update")
      .mockResolvedValue({} as never);
    const updateOrderSpy = vi
      .spyOn(db.order, "updateMany")
      .mockResolvedValue({ count: 1 } as never);
    const origTransaction = db.$transaction.bind(db);
    db.$transaction = (async () => [{}, { count: 1 }]) as unknown as typeof db.$transaction;

    try {
      await withoutLlmEnv(async () => {
        const result = await runAgent({
          runId: "00000000-0000-4000-8000-000000000001",
          orderId: "00000000-0000-4000-8000-000000000002",
        });

        expect(result.status).toBe("FAILED");
        expect(result.error).toMatch(/API key model AI belum dikonfigurasi/);
        expect(createLogSpy).toHaveBeenCalledTimes(1);
      });
    } finally {
      createLogSpy.mockRestore();
      updateRunSpy.mockRestore();
      updateOrderSpy.mockRestore();
      db.$transaction = origTransaction;
    }
  });

  const dbUrl = process.env.DATABASE_URL ?? "";
  const hasDatabase =
    dbUrl.length > 0 && !dbUrl.includes("user:password@");
  const itWithDb = hasDatabase ? it : it.skip;

  itWithDb(
    "approves PENDING_APPROVAL quotation to SENT_READY and rejects conflicting slot with SLOT_CONFLICT",
    async () => {
      await resetDemoData(db);

      const quotationB = await db.quotation.findFirstOrThrow({
        where: { quotation_code: "QT-2026-0002" },
      });
      expect(quotationB.status).toBe("PENDING_APPROVAL");

      const approved = await approveQuotationTx(quotationB.id, {
        approved_by: "Rina",
        note: "Tes integrasi",
      });
      expect(approved.status).toBe("SENT_READY");
      expect(approved.order_status).toBe("AWAITING_PAYMENT");

      // Slot baru terkunci setelah pembayaran masuk.
      expect(
        await db.machineSchedule.count({
          where: { quotation_id: quotationB.id },
        })
      ).toBe(0);
      await db.order.update({
        where: { id: quotationB.order_id },
        data: { status: "CONFIRMED" },
      });
      await schedulePaidOrder(quotationB.order_id);

      // Create a second order/run/quotation on the exact same printer and overlapping window
      const orderC = await db.order.findFirstOrThrow({
        where: { order_code: "ORD-2026-0003" },
      });
      const conflictRun = await db.agentRun.create({
        data: {
          order_id: orderC.id,
          status: "AWAITING_APPROVAL",
          model_name: "gemini-3.8-flash",
        },
      });
      const conflictQuotation = await db.quotation.create({
        data: {
          quotation_code: "QT-2026-9999",
          order_id: orderC.id,
          agent_run_id: conflictRun.id,
          printer_id: quotationB.printer_id,
          status: "PENDING_APPROVAL",
          material_code: "PLA",
          color_name: "Hitam",
          quantity: 1,
          filament_grams_total: 20,
          print_minutes_total: 60,
          proposed_start: quotationB.proposed_start,
          proposed_end: quotationB.proposed_end,
          hpp_idr: 15000,
          rounded_price_idr: 25000,
          max_filament_grams: 23,
          max_print_minutes: 69,
          price_ceiling_idr: 29000,
          max_price_idr: 29000,
          margin_percent: 40,
          reasoning_summary: "Quotation uji konflik slot jadwal mesin cetak.",
        },
      });

      await expect(
        approveQuotationTx(conflictQuotation.id, { approved_by: "Rina" })
      ).rejects.toThrowError(AppError);

      try {
        await approveQuotationTx(conflictQuotation.id, { approved_by: "Rina" });
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe("SLOT_CONFLICT");
        expect((err as AppError).statusCode).toBe(409);
      }

      await resetDemoData(db);
    }
  );
});
