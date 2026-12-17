import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const ARCHITECTURE_POINTS = [
  {
    title: "1. Orchestrator-Worker dengan ReAct Loop",
    description:
      "Agen AI menggunakan Vercel AI SDK (Gemini 2.0 Flash / GPT-4o-mini) untuk memecah tugas pra-produksi secara adaptif hingga maksimal 10 langkah.",
  },
  {
    title: "2. Tool Calling Nyata & Kalkulasi Deterministik",
    description:
      "Agen membaca geometri file .stl/.obj secara langsung (signed tetrahedron volume & deteksi watertight), memeriksa stok filamen dengan cadangan 10%, mencari celah jadwal mesin, dan menghitung HPP dalam Rupiah bulat.",
  },
  {
    title: "3. Jejak Eksekusi Real-Time (Agent Trace)",
    description:
      "Setiap pemikiran (THOUGHT), parameter tool (TOOL_CALL), dan hasil JSON (TOOL_RESULT) beserta durasinya dicatat ke PostgreSQL dan disiarkan melalui SSE.",
  },
  {
    title: "4. Human-in-the-Loop (HITL) Approval Gate",
    description:
      "Agen tidak memiliki akses ke aksi kritis. Setelah membuat draf PENDING_APPROVAL, eksekusi berhenti menunggu pemilik menekan Approve atau Reject, dengan opsi mengedit harga atau slot printer terlebih dahulu.",
  },
  {
    title: "5. Transaksi Serializable & Anti-Overbooking",
    description:
      "Saat disetujui, penguncian slot printer, reservasi stok filamen, dan finalisasi quotation berjalan dalam satu transaksi Serializable yang dilindungi constraint EXCLUDE USING gist PostgreSQL.",
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Tentang PrintFlow Agent
        </h1>
        <p className="text-sm text-muted-foreground">
          Asisten pra-produksi berbasis Agentic AI untuk UMKM studio 3D printing custom — dibangun untuk Tech League 2026 (GDG on Campus IPB University).
        </p>
      </div>

      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="text-base">
            Arsitektur Agen dalam 5 Poin
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {ARCHITECTURE_POINTS.map((point) => (
            <div key={point.title} className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900">
                {point.title}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                {point.description}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex items-start gap-3 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
        <div>
          <strong>Catatan Privasi &amp; Data:</strong> Seluruh data pelanggan, pesanan, stok, dan mesin yang tersedia pada aplikasi dan data seed bersifat <strong>sintetis</strong> (<code>is_synthetic = true</code>) untuk keperluan demonstrasi dan evaluasi.
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href="/demo" className={cn(buttonVariants(), "gap-2")}>
          <span>Buka Mode Demo</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          href="/"
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          Lihat Daftar Pesanan
        </Link>
      </div>
    </div>
  );
}
