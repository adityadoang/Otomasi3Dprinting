import { upload } from "@vercel/blob/client";

// Cukup untuk file 20 MB di koneksi sekitar 1 Mbps.
const UPLOAD_TIMEOUT_MS = 4 * 60_000;

type UploadResponse = { file_id?: string; error?: { message?: string } };

async function readFileId(res: Response): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as UploadResponse;
  if (!res.ok || !data.file_id) {
    throw new Error(data.error?.message ?? "Gagal mengunggah file model 3D.");
  }
  return data.file_id;
}

/** Mengunggah model lalu mengembalikan ID-nya di tabel model_files. */
export async function uploadModelFile(file: File): Promise<string> {
  const modeRes = await fetch("/api/files/mode", { cache: "no-store" });
  const modeData = (await modeRes.json().catch(() => ({}))) as {
    mode?: "blob" | "local";
    error?: { message?: string };
  };
  if (!modeRes.ok) {
    throw new Error(
      modeData.error?.message ?? "Penyimpanan file tidak tersedia."
    );
  }

  if (modeData.mode === "blob") {
    const ext = file.name.toLowerCase().endsWith(".obj") ? ".obj" : ".stl";
    const name = `${crypto.randomUUID()}${ext}`;
    await upload(`uploads/${name}`, file, {
      access: "private",
      handleUploadUrl: "/api/files/upload-token",
    });
    return readFileId(
      await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stored_name: name, original_name: file.name }),
      })
    );
  }

  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch("/api/files", {
    method: "POST",
    body: formData,
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  }).catch((err: unknown) => {
    throw new Error(
      err instanceof DOMException && err.name === "TimeoutError"
        ? "Unggahan terlalu lama tanpa jawaban. Periksa koneksi, lalu coba lagi."
        : "Koneksi terputus saat mengunggah. Coba lagi."
    );
  });
  return readFileId(res);
}

const MAX_IMAGE_SIDE = 1600;
const SAFE_REQUEST_BYTES = 3 * 1024 * 1024;

/** Mengecilkan foto besar agar muat dalam batas body 4,5 MB di Vercel. */
export async function shrinkImage(file: File): Promise<File> {
  if (file.size <= SAFE_REQUEST_BYTES) {
    return file;
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(
    1,
    MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height)
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser tidak dapat memproses gambar ini.");
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.88)
  );
  if (!blob) {
    throw new Error("Gagal mengecilkan gambar referensi.");
  }
  return new File([blob], file.name.replace(/\.\w+$/, ".jpg"), {
    type: "image/jpeg",
  });
}
