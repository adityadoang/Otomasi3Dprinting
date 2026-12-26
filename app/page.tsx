import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatusBadge } from "@/components/agent-trace/StatusBadge";
import { LayerStack } from "@/components/shared/LayerStack";
import { Logo } from "@/components/shared/Logo";
import {
  Fact,
  Panel,
  pillOutline,
  pillPrimary,
} from "@/components/shared/ui";
import { listReadyPrinters, type ReadyPrinter } from "@/lib/printers/service";
import { cn } from "@/lib/utils";
import { MATERIAL_LABEL } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "PrintFlow | Jasa cetak 3D dengan harga yang tidak akan naik",
};

const STEPS = [
  {
    actor: "Kamu",
    title: "Unggah file dan isi formulir",
    text: "File 3D, bahan, warna, jumlah, dan tanggal kamu membutuhkannya",
  },
  {
    actor: "Agen AI",
    title: "Hitung harga tertinggi",
    text: "Berat filamen, lama cetak, stok, dan jadwal mesin dibaca dari filemu, lalu ditambah cadangan untuk selisih hitungan",
  },
  {
    actor: "Penjual",
    title: "Periksa dan setujui",
    text: "Hasil hitungan agen bisa diubah atau ditolak. Tidak ada tagihan yang terkirim tanpa persetujuan penjual.",
  },
  {
    actor: "Kamu",
    title: "Bayar DP 50% atau lunas",
    text: "Pembayaran terkonfirmasi otomatis. Cetak masuk antrean setelah uang diterima, dan kamu langsung tahu kapan selesai.",
  },
];

const PLA_COLORS = [
  ["Hitam", "hitam"],
  ["Putih", "putih"],
  ["Merah", "merah"],
  ["Oranye", "oranye"],
];

const OTHER_MATERIALS = [
  [
    "PETG",
    "spool-transparan",
    "Rp205 per gram",
    "Tahan air dan benturan, tersedia bening",
  ],
  [
    "ABS",
    "spool-abu",
    "Rp175 per gram",
    "Tahan panas, untuk casing dan komponen mesin",
  ],
];

// Contoh dari pesanan ORD-2026-0005 di data demo.
const EXAMPLE = { max: 103_000, final: 70_500, percent: 62 };

// Siluet pot_spiral.stl dari computeSilhouette, dari bawah ke atas.
const POT = {
  height_ratio: 1.1,
  silhouette: [
    0.71, 0.74, 0.77, 0.8, 0.83, 0.85, 0.87, 0.89, 0.9, 0.91, 0.91, 0.93, 0.96,
    0.97, 0.99, 1, 1, 1,
  ],
};

/** Contoh tetap, bukan pesanan yang sedang berjalan. */
function ExampleOrder() {
  return (
    <Panel
      aria-label="Contoh pesanan"
      className="relative -mt-10 grid gap-6 sm:p-8 lg:-mt-0 lg:grid-cols-[auto_1fr_16.5rem] lg:gap-10"
    >
      <div className="flex items-end gap-5">
        <div className="h-40 w-44 shrink-0">
          <LayerStack percent={EXAMPLE.percent} color="#f26b21" shape={POT} />
        </div>
        <div>
          <p className="text-3xl font-semibold tracking-tight">
            {EXAMPLE.percent}%
          </p>
          <p className="text-sm text-neutral-600">tercetak</p>
        </div>
      </div>
      <div className="flex flex-col justify-center gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
          <div>
            <p className="text-xs text-ink-soft">Contoh pesanan</p>
            <p className="mt-1 text-xl font-semibold">pot_spiral.stl</p>
          </div>
          <StatusBadge status="PRINTING" />
        </div>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Fact label="Bahan">PLA Oranye, 2 buah</Fact>
          <Fact label="Mesin">Bambu A1 #1</Fact>
          <Fact label="Selesai paling lambat">Hari ini, 15.45 WIB</Fact>
        </dl>
      </div>
      <div className="flex flex-col justify-center rounded-2xl bg-neutral-100 p-6">
        <p className="text-sm font-medium">Maksimal</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight">
          {formatIdr(EXAMPLE.max)}
        </p>
        <p className="mt-1 text-sm text-neutral-600">Bisa lebih murah</p>
      </div>
    </Panel>
  );
}

export default async function LandingPage() {
  const saving = EXAMPLE.max - EXAMPLE.final;
  const downPayment = EXAMPLE.max / 2;

  let readyPrinters: ReadyPrinter[] = [];
  try {
    readyPrinters = await listReadyPrinters();
  } catch {
    readyPrinters = [];
  }
  const readyMaterials = new Set(
    readyPrinters.flatMap((printer) => printer.supported_materials)
  );
  const visibleOtherMaterials = OTHER_MATERIALS.filter(([name]) =>
    readyMaterials.has(name as "PETG" | "ABS")
  );

  return (
    <div className="space-y-16 pb-10 text-neutral-900 sm:space-y-24">
      <div>
        <section className="relative left-1/2 -mt-22 w-screen -translate-x-1/2">
          <div
            aria-hidden
            className="absolute top-0 right-0 -bottom-8 w-full max-w-[1440px] mask-b-from-95% max-lg:hidden"
          >
            <Image
              src="/landing/hero.webp"
              alt=""
              fill
              priority
              sizes="(min-width: 1440px) 1440px, 100vw"
              className="object-cover object-top"
            />
          </div>
          <div className="relative mx-auto max-w-7xl px-4 pt-32 sm:px-6 lg:min-h-[min(49vw,44rem)] lg:pt-38 lg:pb-12">
            <h1 className="max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl lg:max-w-md xl:max-w-xl xl:text-6xl">
              Kirim file 3D, terima harga yang tidak akan naik
            </h1>
            <p className="mt-5 max-w-md text-neutral-700">
              Agen AI menghitung bahan, waktu mesin, dan jadwal. Penjual
              memeriksanya sebelum tagihan dikirim.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/orders/new" className={pillPrimary}>
                Pesan cetakan
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <a href="#cek-pesanan" className={pillOutline}>
                Cek pesanan
              </a>
            </div>
          </div>
          <div className="relative mt-4 h-72 sm:h-96 lg:hidden">
            <Image
              src="/landing/hero.webp"
              alt="Pot spiral oranye sedang dicetak oleh mesin 3D"
              fill
              sizes="100vw"
              className="object-cover object-[75%_50%]"
            />
          </div>
        </section>
        <ExampleOrder />
      </div>

      <section
        id="cek-pesanan"
        className="grid scroll-mt-20 gap-6 md:grid-cols-2"
      >
        <div>
          <h2 className="text-2xl font-semibold">Pesananmu sampai mana?</h2>
          <p className="mt-2 max-w-sm text-sm text-neutral-600">
            Masuk dulu dengan akun yang dipakai memesan, supaya hanya kamu yang
            melihat isi pesananmu
          </p>
        </div>
        <form action="/orders" className="space-y-2">
          <label htmlFor="code" className="text-sm font-medium">
            Nomor pesanan
          </label>
          <div className="flex flex-wrap gap-3">
            <input
              id="code"
              name="code"
              required
              maxLength={20}
              placeholder="ORD-2026-0005"
              className="h-11 min-w-0 flex-1 basis-48 rounded-xl border border-neutral-300 bg-white px-4 text-sm outline-none focus-visible:border-neutral-900 focus-visible:ring-2 focus-visible:ring-neutral-300"
            />
            <button type="submit" className={pillOutline}>
              Masuk dan cek
            </button>
          </div>
        </form>
      </section>

      <section
        id="cara-kerja"
        className="grid scroll-mt-20 gap-8 lg:grid-cols-[2fr_3fr]"
      >
        <div>
          <h2 className="text-3xl font-semibold text-balance">
            Agen menghitung, orang memutuskan
          </h2>
          <p className="mt-3 text-sm text-neutral-600">
            Empat langkah dari file sampai mesin mulai mencetak
          </p>
        </div>
        <ol className="divide-y divide-neutral-300 border-y border-neutral-300">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="grid gap-x-6 gap-y-3 py-7 sm:grid-cols-[8rem_1fr]"
            >
              <span className="flex items-center gap-5 self-start text-sm text-neutral-600">
                {index + 1}
                <span
                  className={cn(
                    "inline-flex h-6 items-center rounded-lg px-2 text-xs font-medium",
                    step.actor === "Agen AI"
                      ? "bg-ink text-white"
                      : "bg-neutral-200 text-ink"
                  )}
                >
                  {step.actor}
                </span>
              </span>
              <div>
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="mt-1 text-sm text-neutral-600">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <Panel id="harga" className="scroll-mt-20 sm:p-12">
        <div className="grid gap-4 md:grid-cols-2">
          <h2 className="text-3xl font-semibold">Harga hanya bisa turun</h2>
          <p className="text-neutral-600">
            Kalau berat atau waktu cetak melebihi hitungan, kelebihannya
            ditanggung penjual
          </p>
        </div>
        <div className="mt-10 space-y-6 text-sm">
          <div>
            <p className="flex justify-between gap-4">
              <span>Harga maksimal, kamu terima sebelum membayar</span>
              <strong className="text-base font-semibold tabular-nums">
                {formatIdr(EXAMPLE.max)}
              </strong>
            </p>
            <div className="mt-2 h-7 rounded-lg bg-neutral-200" aria-hidden />
          </div>
          <div>
            <p className="flex justify-between gap-4">
              <span>Harga akhir, dari berat dan waktu cetak sebenarnya</span>
              <strong className="text-base font-semibold tabular-nums">
                {formatIdr(EXAMPLE.final)}
              </strong>
            </p>
            <div className="mt-2 flex h-7 gap-1" aria-hidden>
              <div
                className="rounded-lg bg-neutral-900"
                style={{ width: `${(EXAMPLE.final / EXAMPLE.max) * 100}%` }}
              />
              <div className="flex flex-1 items-center justify-center rounded-lg bg-green-100 text-xs font-medium text-green-800">
                <span className="max-md:hidden">
                  Selisih {formatIdr(saving)}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-10 grid gap-6 border-t pt-8 text-sm md:grid-cols-2">
          <div>
            <h3 className="font-semibold">Bayar lunas di awal</h3>
            <p className="mt-1 text-neutral-600">
              Selisih {formatIdr(saving)} dikembalikan setelah kamu
              mengonfirmasinya
            </p>
          </div>
          <div>
            <h3 className="font-semibold">Bayar DP 50%</h3>
            <p className="mt-1 text-neutral-600">
              DP {formatIdr(downPayment)}. Sisa tagihan turun dari{" "}
              {formatIdr(downPayment)} menjadi{" "}
              {formatIdr(EXAMPLE.final - downPayment)}.
            </p>
          </div>
        </div>
        <p className="mt-8 text-xs text-neutral-600">
          Contoh dari pesanan pot_spiral.stl, 2 buah
        </p>
      </Panel>

      <section id="bahan" className="scroll-mt-20">
        <h2 className="text-3xl font-semibold">Bahan yang bisa kamu pilih</h2>
        {readyMaterials.size > 0 ? (
          <div className="mt-6 grid gap-4 lg:grid-cols-[4fr_3fr]">
            {readyMaterials.has("PLA") && (
              <Panel>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-xl font-semibold">PLA</h3>
                  <span className="text-sm">Rp165 sampai Rp185 per gram</span>
                </div>
                <p className="mt-1 text-sm text-neutral-600">
                  Kaku dan rapi, cocok untuk pajangan, pot, dan gantungan kunci
                </p>
                <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {PLA_COLORS.map(([label, file]) => (
                    <li key={file} className="text-center text-sm">
                      <Image
                        src={`/landing/spool-${file}.webp`}
                        alt=""
                        width={140}
                        height={140}
                        className="mx-auto h-28 w-auto object-contain"
                      />
                      {label}
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {visibleOtherMaterials.length > 0 && (
              <div className="grid gap-4">
                {visibleOtherMaterials.map(([name, file, price, text]) => (
                  <Panel key={name} className="flex items-center gap-5">
                    <Image
                      src={`/landing/${file}.webp`}
                      alt=""
                      width={96}
                      height={96}
                      className="h-20 w-auto object-contain"
                    />
                    <div>
                      <h3 className="text-xl font-semibold">{name}</h3>
                      <p className="text-sm">{price}</p>
                      <p className="mt-1 text-sm text-neutral-600">{text}</p>
                    </div>
                  </Panel>
                ))}
              </div>
            )}
          </div>
        ) : (
          <Panel className="mt-6">
            <p className="text-sm text-neutral-600">
              Belum ada mesin yang berstatus Ready saat ini.
            </p>
          </Panel>
        )}
        {readyMaterials.has("RESIN_STD") && (
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[20px] border border-neutral-300 px-5 py-4 sm:px-6">
            <Image
              src="/landing/resin-abu.webp"
              alt=""
              width={64}
              height={64}
              className="h-14 w-auto object-contain"
            />
            <div className="min-w-0 flex-1 basis-40">
              <h3 className="font-semibold">Resin</h3>
              <p className="text-sm text-neutral-600">
                Untuk detail sangat halus dan permukaan mulus.
              </p>
            </div>
            <span className="inline-flex h-6 items-center rounded-lg bg-emerald-100 px-2 text-xs font-medium text-emerald-800">
              Ready
            </span>
          </div>
        )}
        {readyPrinters.length > 0 && (
          <div className="mt-8">
            <h3 className="text-xl font-semibold">Mesin yang siap mencetak</h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {readyPrinters.map((printer) => (
                <Panel key={printer.id} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{printer.name}</p>
                    <span className="inline-flex h-6 items-center rounded-lg bg-emerald-100 px-2 text-xs font-medium text-emerald-800">
                      Ready
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600">
                    {printer.brand} {printer.model} • Area cetak{" "}
                    {printer.build_volume_mm} mm
                  </p>
                  <p className="text-xs text-ink-soft">
                    Bahan:{" "}
                    {printer.supported_materials
                      .map((m) => MATERIAL_LABEL[m])
                      .join(", ")}
                  </p>
                </Panel>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="grid items-center gap-8 md:grid-cols-2">
        <div>
          <h2 className="text-3xl font-semibold">
            Punya file yang mau dicetak?
          </h2>
          <p className="mt-3 max-w-sm text-neutral-600">
            Kamu baru membayar setelah melihat harga maksimal dan perkiraan
            selesainya
          </p>
          <Link href="/orders/new" className={`${pillPrimary} mt-6`}>
            Pesan cetakan
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <Image
          src="/landing/pot.webp"
          alt="Pot spiral oranye hasil cetak 3D"
          width={700}
          height={700}
          className="mx-auto h-72 w-auto object-contain sm:h-96"
        />
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-300 pt-8 text-sm text-neutral-600">
        <Logo />
        <p>
          Jasa cetak 3D dengan harga yang dihitung agen AI dan diperiksa
          penjual.{" "}
          <Link href="/about" className="text-ink underline underline-offset-4">
            Tentang aplikasi ini
          </Link>
        </p>
      </footer>
    </div>
  );
}
