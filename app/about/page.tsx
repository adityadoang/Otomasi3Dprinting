import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/shared/ui";

export const metadata: Metadata = { title: "Tentang" };

const POINTS = [
  {
    title: "Satu agen, delapan tool",
    text: "Agen dibangun dengan Vercel AI SDK. Model bahasanya memilih tool yang dipakai dan urutannya, paling banyak dua belas langkah untuk satu pesanan.",
  },
  {
    title: "Angka dihitung kode, bukan model AI",
    text: "Volume dibaca dari mesh .stl atau .obj. Berat, waktu, biaya, dan harga maksimal dihitung ulang di server saat penawaran disimpan, jadi angka dari model AI tidak pernah dipakai langsung.",
  },
  {
    title: "Setiap langkah tercatat",
    text: "Pertimbangan agen, tool yang dipanggil, hasil, dan durasinya disimpan di PostgreSQL dan tampil langsung di halaman pesanan.",
  },
  {
    title: "Penjual memutuskan",
    text: "Agen berhenti setelah menyusun penawaran. Penjual bisa menyetujui, menurunkan harga, mengganti mesin, atau menolak. Tagihan baru terkirim setelah disetujui.",
  },
  {
    title: "Mesin tidak bisa dipesan dua kali",
    text: "Mesin dan stok dipesan saat pembayaran masuk, dalam satu transaksi Serializable. Database menolak jadwal yang bertumpuk di mesin yang sama.",
  },
];

export default function AboutPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Tentang PrintFlow Agent"
        description="Asisten pra-produksi untuk jasa cetak 3D, dibuat untuk Tech League 2026, GDG on Campus IPB University"
      />
      <Panel className="sm:p-8">
        <dl className="space-y-6">
          {POINTS.map((point) => (
            <div key={point.title}>
              <dt className="font-semibold">{point.title}</dt>
              <dd className="mt-1 text-sm text-neutral-600">{point.text}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <p className="text-sm text-neutral-600">
        Semua pelanggan, pesanan, stok, dan mesin di aplikasi ini data buatan
        untuk keperluan demo.
      </p>
    </div>
  );
}
