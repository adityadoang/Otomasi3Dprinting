"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Loader2,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getActiveLlmOverride } from "@/lib/client/llm-storage";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function DemoConsole({
  demoOrderId,
  demoOrderCode,
}: {
  demoOrderId: string | null;
  demoOrderCode: string;
}) {
  const router = useRouter();
  const [isRunning, setIsRunning] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleRunScenario() {
    setErrorMsg(null);
    setIsRunning(true);
    try {
      const llmConfig = getActiveLlmOverride();
      const res = await fetch("/api/demo/run-scenario", {
        method: "POST",
        ...(llmConfig
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ llm_config: llmConfig }),
            }
          : {}),
      });
      const data = (await res.json()) as {
        order_id?: string;
        run_id?: string;
        error?: { message?: string };
      };

      if (!res.ok || !data.order_id || !data.run_id) {
        throw new Error(
          data.error?.message ?? "Gagal menjalankan skenario demo."
        );
      }

      toast.success("Skenario demo dimulai! Membuka jejak eksekusi agen...");
      router.push(`/orders/${data.order_id}?runId=${data.run_id}`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal menjalankan skenario demo.";
      setErrorMsg(msg);
      toast.error(msg);
      setIsRunning(false);
    }
  }

  async function handleResetDemo() {
    setErrorMsg(null);
    setIsResetting(true);
    try {
      const res = await fetch("/api/demo/reset", { method: "GET" });
      const data = (await res.json()) as {
        message?: string;
        error?: { message?: string };
      };

      if (!res.ok) {
        throw new Error(data.error?.message ?? "Gagal mereset data demo.");
      }

      setResetDialogOpen(false);
      toast.success(data.message ?? "Data demo berhasil direset.");
      router.refresh();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal mereset data demo.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsResetting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="rounded-2xl border bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 p-6 text-white shadow-sm sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-sky-500/20 px-3 py-1 text-xs font-medium text-sky-300">
          <Bot className="h-3.5 w-3.5" />
          <span>Public Demo Mode • Tanpa Login</span>
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
          Uji Coba PrintFlow Agent dalam 3 Menit
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
          Lihat bagaimana agen AI otonom memproses pesanan <strong>{demoOrderCode}</strong> (20 pcs gantungan nama PLA Putih) dari file 3D hingga draf quotation, lalu berhenti di checkpoint Human-in-the-Loop menunggu persetujuan Anda.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="lg"
            onClick={handleRunScenario}
            disabled={isRunning}
            className="gap-2 bg-sky-500 text-slate-950 hover:bg-sky-400"
          >
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            <span>
              {isRunning ? "Memulai Skenario..." : "Jalankan Skenario Demo"}
            </span>
          </Button>

          {demoOrderId && (
            <Link
              href={`/orders/${demoOrderId}`}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "gap-2 border-slate-700 bg-slate-800/70 text-white hover:bg-slate-800 hover:text-white"
              )}
            >
              <span>Buka Pesanan {demoOrderCode}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}

          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => setResetDialogOpen(true)}
            disabled={isRunning || isResetting}
            className="gap-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Reset Data Demo</span>
          </Button>
        </div>

        {errorMsg && (
          <div
            className="mt-4 rounded-lg border border-red-400/50 bg-red-950/60 p-3 text-xs text-red-200"
            role="alert"
          >
            {errorMsg}
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Bot className="h-4 w-4 text-sky-600" />
              <span>1. Tool Calling Nyata</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs leading-relaxed text-muted-foreground">
            Agen memanggil 6 tool terstruktur: parsing geometri STL/OBJ, hitung estimasi filamen, cek stok, cari slot mesin kosong, hitung HPP, dan buat draf quotation.
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldCheck className="h-4 w-4 text-violet-600" />
              <span>2. Checkpoint HITL</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs leading-relaxed text-muted-foreground">
            Agen dilarang keras mengunci mesin atau mengurangi stok sendiri. Proses berhenti di <code>PENDING_APPROVAL</code> hingga manusia menekan Approve atau Reject.
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>3. Anti-Overbooking DB</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs leading-relaxed text-muted-foreground">
            Saat disetujui, transaksi PostgreSQL <code>Serializable</code> dan constraint <code>EXCLUDE USING gist</code> menjamin 0 bentrok slot mesin.
          </CardContent>
        </Card>
      </div>

      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Data Demo?</DialogTitle>
            <DialogDescription>
              Seluruh pesanan, jadwal mesin, log agen, dan stok filamen akan dikembalikan ke data seed sintetis awal.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setResetDialogOpen(false)}
              disabled={isResetting}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleResetDemo}
              disabled={isResetting}
            >
              {isResetting && (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              )}
              Ya, Reset Sekarang
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
