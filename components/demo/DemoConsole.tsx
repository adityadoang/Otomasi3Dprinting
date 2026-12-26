"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import {
  FormError,
  PageHeader,
  Panel,
  pillOutline,
  pillPrimary,
} from "@/components/shared/ui";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getActiveLlmOverride } from "@/lib/client/llm-storage";
import { RESET_CONFIRMATION } from "@/lib/demo/confirmation";
import { cn } from "@/lib/utils";

const POINTS = [
  {
    title: "Angka dari database",
    text: "Delapan tool membaca geometri file, stok, jadwal, dan tarif dari database. Hitungannya dikerjakan server, bukan ditebak model AI.",
  },
  {
    title: "Keputusan tetap di tanganmu",
    text: "Agen tidak bisa memesan mesin, mengurangi stok, atau mengirim tagihan. Semuanya menunggu persetujuan penjual.",
  },
  {
    title: "Jadwal tidak bisa bentrok",
    text: "PostgreSQL menolak dua cetakan di mesin dan jam yang sama, walau pembayarannya masuk bersamaan.",
  },
];

export function DemoConsole({
  demoOrderId,
  demoOrderCode,
  registeredOrders,
}: {
  demoOrderId: string | null;
  demoOrderCode: string;
  registeredOrders: number;
}) {
  const router = useRouter();
  const [isRunning, setIsRunning] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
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
          data.error?.message ?? "Gagal menjalankan demo."
        );
      }

      toast.success("Demo dimulai.");
      router.push(`/orders/${data.order_id}?runId=${data.run_id}`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal menjalankan demo.";
      setErrorMsg(msg);
      toast.error(msg);
      setIsRunning(false);
    }
  }

  async function handleResetDemo() {
    setErrorMsg(null);
    setIsResetting(true);
    try {
      const res = await fetch("/api/demo/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation }),
      });
      const data = (await res.json()) as {
        message?: string;
        error?: { message?: string };
      };

      if (!res.ok) {
        throw new Error(data.error?.message ?? "Gagal mengembalikan data.");
      }

      setResetDialogOpen(false);
      toast.success(data.message ?? "Data contoh sudah kembali.");
      router.refresh();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Gagal mengembalikan data.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsResetting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Demo"
        description="Jalankan agen dari awal dan ikuti setiap langkahnya"
      />
      <div className="space-y-4">
        <Panel className="sm:p-8">
          <p className="text-xs text-ink-soft">{demoOrderCode}</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">
            20 gantungan nama, PLA Putih
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-neutral-600">
            Agen membaca file 3D, menghitung berat dan waktu, memeriksa stok,
            mencari mesin kosong, lalu menyusun harga maksimal. Setelah itu agen
            berhenti dan menunggu keputusanmu.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRunScenario}
              disabled={isRunning}
              className={pillPrimary}
            >
              {isRunning ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Play className="h-4 w-4" aria-hidden />
              )}
              {isRunning ? "Memulai" : "Jalankan demo"}
            </button>
            {demoOrderId && (
              <Link href={`/orders/${demoOrderId}`} className={pillOutline}>
                Buka pesanannya
              </Link>
            )}
          </div>
          <div className="mt-4">
            <FormError message={errorMsg} />
          </div>
        </Panel>

        <div className="grid gap-4 md:grid-cols-3">
          {POINTS.map((point) => (
            <Panel key={point.title}>
              <h2 className="font-semibold">{point.title}</h2>
              <p className="mt-2 text-sm text-neutral-600">{point.text}</p>
            </Panel>
          ))}
        </div>

        <Panel className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">Kembalikan data contoh</h2>
            <p className="mt-1 text-sm text-neutral-600">
              Pesanan, jadwal, jejak agen, dan stok kembali ke keadaan awal
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmation("");
              setResetDialogOpen(true);
            }}
            disabled={isRunning || isResetting}
            className={pillOutline}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            Kembalikan data
          </button>
        </Panel>
      </div>

      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kembalikan data contoh</DialogTitle>
            <DialogDescription>
              Semua pesanan, jadwal, jejak agen, dan perubahan stok dihapus lalu
              diganti data contoh.
              {registeredOrders > 0 &&
                ` Termasuk ${registeredOrders} pesanan dari orang yang mendaftar sendiri.`}{" "}
              Ini tidak bisa dibatalkan.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reset-confirmation">
              Ketik {RESET_CONFIRMATION} untuk melanjutkan
            </Label>
            <Input
              id="reset-confirmation"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
              disabled={isResetting}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetDialogOpen(false)}
              disabled={isResetting}
              className={pillOutline}
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleResetDemo}
              disabled={isResetting || confirmation !== RESET_CONFIRMATION}
              className={cn(pillPrimary, "bg-red-700 hover:bg-red-800")}
            >
              {isResetting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              )}
              Hapus dan kembalikan
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
