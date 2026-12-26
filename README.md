# PrintFlow Agent

Asisten pra-produksi untuk jasa 3D printing custom. Agen AI mengukur model 3D, menghitung filamen dan waktu cetak, mengecek stok, mencari slot mesin, lalu menyusun draf penawaran harga. Penjual yang memutuskan: tanpa persetujuannya, pembeli tidak menerima tagihan. Mesin dan stok baru dipesan setelah pembayaran masuk.

Dibuat untuk Tech League 2026, cabang Software Development.

- Aplikasi: _[PrintFlow Agent](https://blaterk.rakuhatoru.cloud/)_

## Key features

- **Agen dengan tool calling.** Agen memanggil tool terstruktur untuk geometri, estimasi, stok, jadwal, biaya, dan draf penawaran. Setiap langkah tercatat dan tampil langsung.
- **Human-in-the-loop.** Agen berhenti di status menunggu persetujuan. Penjual bisa menurunkan harga, mengganti slot, menyetujui, atau menolak dengan alasan.
- **Harga maksimal.** Pembeli menerima hitungan agen ditambah cadangan 15%. Harga akhir dihitung dari pemakaian sebenarnya dan tidak bisa melewatinya. Aturan ini juga dijaga constraint database.
- **Pembayaran.** Pembeli memilih DP 50% atau lunas lewat halaman simulasi, dan pesanannya terkonfirmasi otomatis. Kodenya siap disambungkan ke Midtrans Sandbox. Selisih harga memotong sisa tagihan atau dikembalikan setelah pembeli menyetujuinya.
- **Dua peran.** Pembeli mendaftar sendiri dan hanya melihat pesanannya sendiri. Agen berjalan otomatis untuk pesanan pembeli, dan hanya penjual yang bisa mengulang atau menyetujuinya.
- **Harga dihitung server.** Agen memilih warna, infill, dinding, dan slot. Gramasi, durasi, HPP, dan harga yang tersimpan selalu dihitung dari database.
- **Penjadwalan transaksional.** Setelah pembayaran masuk, penguncian slot mesin dan reservasi stok terjadi dalam satu transaksi `Serializable`, dijaga constraint database terhadap jadwal ganda.
- **Dasbor penjual.** Pesanan yang perlu ditindak, cetakan yang sedang berjalan, pembayaran tujuh hari terakhir, dan filamen yang menipis.
- **Jadwal mesin.** Papan dua hari untuk semua mesin, berisi cetakan yang sudah dibayar dan usulan agen yang belum mengikat. Mesin dihitung berjalan 24 jam.
- **Stok filamen.** Penjual menambah filamen dan mencatat pembelian. Filamen di bawah 500 gram ditandai menipis, dan filamen untuk pesanan yang sudah dibayar dipisahkan.
- **Kemajuan cetak.** Pembeli melihat perkiraan kemajuan berbentuk siluet modelnya. Angkanya dihitung dari waktu mulai, bukan dibaca dari mesin.
- **Teks atau foto ke 3D.** Model bisa dibuat dari deskripsi (Sculta) atau foto (Hunyuan3D / TripoSG di Hugging Face).

## Pages

| Halaman | Untuk | Isi |
| --- | --- | --- |
| `/` | Semua | Cara kerja, contoh harga, bahan, dan cek nomor pesanan |
| `/login`, `/register` | Semua | Masuk dan daftar sebagai pembeli |
| `/about` | Semua | Penjelasan singkat cara kerja aplikasi |
| `/orders` | Pembeli, penjual | Pembeli melihat pesanannya sendiri, penjual melihat semuanya |
| `/orders/new` | Pembeli, penjual | Formulir pesanan dengan unggah `.stl` atau `.obj` |
| `/orders/[id]` | Pembeli, penjual | Pembeli membayar dan memantau; penjual memeriksa jejak agen, menyetujui, dan mencatat produksi |
| `/pay/[id]` | Pembeli | Simulasi pembayaran, hanya bila Midtrans tidak diisi |
| `/dashboard` | Penjual | Ringkasan hari ini |
| `/schedule` | Penjual | Jadwal mesin |
| `/inventory` | Penjual | Stok filamen, tambah filamen, dan catat pembelian |
| `/pricing` | Penjual | Harga normal dan tertinggi, margin, harga minimum, dan biaya finishing |
| `/demo` | Penjual | Menjalankan skenario demo dan mengembalikan data contoh |

## Tech stack

Next.js 15, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Prisma 6 dan PostgreSQL, Vercel AI SDK 6 dengan Gemini, Vercel Blob, three.js, Sculta, Vitest.

## System prerequisites

- Node.js 22 atau lebih baru
- Database PostgreSQL (lokal atau layanan seperti Neon)
- API key Gemini, OpenAI, atau layanan yang kompatibel dengan OpenAI
- Python 3.10 atau lebih baru, tidak wajib. Dipakai untuk memeriksa dan memperbaiki mesh hasil teks atau foto ke 3D. Tanpa Python, aplikasi memakai pemeriksaan bawaan yang lebih sederhana dan 2 tes `postprocess-pipeline` gagal

## Environment variables

Salin `.env.example` menjadi `.env`, lalu isi. Di Vercel, isi lewat dashboard Environment Variables. Jangan pernah commit nilainya.

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | Ya | Koneksi PostgreSQL |
| `AUTH_SECRET` | Ya | Penanda tangan sesi login, minimal 32 karakter acak |
| `DEMO_ACCOUNT_PASSWORD` | Untuk demo | Kata sandi akun demo. Bila kosong, seed tidak membuat akun demo |
| `BLOB_READ_WRITE_TOKEN` | Di Vercel | Token Vercel Blob dengan akses **private**. Di lokal boleh kosong, file masuk ke folder `.uploads` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Salah satu LLM | API key Gemini |
| `GOOGLE_GENERATIVE_AI_MODEL` | Tidak | Bawaan `gemini-3.8-flash` |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Salah satu LLM | Alternatif OpenAI |
| `CUSTOM_LLM_BASE_URL`, `CUSTOM_LLM_API_KEY`, `CUSTOM_LLM_MODEL` | Salah satu LLM | Alternatif kompatibel OpenAI, didahulukan bila ketiganya terisi. Ollama atau server LLM sendiri hanya bisa diisi di sini, tidak lewat menu di aplikasi |
| `MIDTRANS_SERVER_KEY` | Tidak | Server key **sandbox** Midtrans. Bila kosong dan mode demo aktif, pembayaran memakai halaman simulasi |
| `HF_TOKEN` | Tidak | Menambah kuota foto ke 3D di Hugging Face |
| `PYTHON_BIN` | Tidak | Lokasi Python untuk pemeriksaan mesh. Bawaan `python` |
| `DEMO_MODE_ENABLED` | Tidak | Bawaan `true`. Di mode demo, nama dan nomor pendaftar disamarkan dari akun penjual karena akunnya dipakai bersama. `false` menampilkannya lengkap, serta mematikan halaman demo dan simulasi pembayaran |

Membuat `AUTH_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## Getting started

```bash
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Untuk pemeriksaan mesh dengan Python:

```bash
python -m pip install -r scripts/requirements-mesh.txt
```

Bila Python ada di lokasi lain, isi `PYTHON_BIN` di `.env` dengan alamat lengkapnya.

Buka http://localhost:3000.

`npm run db:seed` **menghapus semua pesanan** lalu mengisi ulang data contoh, termasuk mesin dan stok filamen. Tanggalnya dihitung dari waktu seed dijalankan, jadi jalankan lagi tepat sebelum demo supaya cetakan contoh tidak tampak terlambat.

Pengujian: `npm test`. Tes integrasi database dilewati bila `DATABASE_URL` kosong. Bila terisi, tes itu **mereset data**, jadi jangan arahkan ke database yang dipakai.

Di Vercel, fungsi agen memakai durasi sampai 300 detik. Jalankan migrasi dan seed dari komputer dengan `DATABASE_URL` milik database produksi.

### Midtrans Sandbox

Isi `MIDTRANS_SERVER_KEY`, lalu di dashboard sandbox Midtrans atur Payment Notification URL ke `https://<domain>/api/payments/midtrans/notification`. Server selalu menanyakan status ke Midtrans, jadi notifikasi palsu tidak bisa melunasi tagihan. Di lokal notifikasi tidak bisa masuk, dan halaman pesanan mengecek statusnya sendiri.

## Usage example

1. Masuk sebagai penjual, buka **Demo**, lalu tekan **Jalankan demo**.
2. Amati agen memproses pesanan `ORD-2026-0002` langkah demi langkah.
3. Saat agen berhenti, periksa harga dan jadwal, lalu setujui atau tolak.
4. Masuk sebagai pembeli, buka `ORD-2026-0005`, pilih DP atau lunas, lalu bayar. Mesin langsung terjadwal.
5. Kembali sebagai penjual, tekan **Mulai cetak**, lalu **Selesai cetak** dengan berat dan waktu sebenarnya. Harga akhir muncul di kedua sisi.
6. Sebagai pembeli, buka `ORD-2026-0001` untuk menyetujui pengembalian selisih harga, dan `ORD-2026-0006` untuk melihat cetakan yang sedang berjalan.
7. Sebagai penjual, buka **Jadwal Mesin** untuk melihat slot yang terisi, lalu **Stok Filamen** dan tekan **Catat pembelian** pada PLA Merah.

## Demo credentials

| Peran | Email | Kata sandi |
| --- | --- | --- |
| Penjual | `penjual@printflow.test` | _isi sebelum pengumpulan_ |
| Pembeli | `pembeli@printflow.test` | _isi sebelum pengumpulan_ |

## License & acknowledgments

Lisensi: _tentukan sebelum pengumpulan_.

Seluruh data pelanggan, pesanan, dan model contoh bersifat sintetis. Proyek ini memakai Next.js, Prisma, Vercel AI SDK, shadcn/ui, Lucide, three.js, dan Sculta, serta model Hunyuan3D (Tencent) dan TripoSG (VAST-AI) lewat Hugging Face. Kode dikembangkan dengan bantuan alat AI.
