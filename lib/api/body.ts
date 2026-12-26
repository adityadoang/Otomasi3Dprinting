import { MAX_UPLOAD_BYTES } from "@/lib/files/limits";
import { AppError, ERROR_CODES } from "@/lib/errors";

const MAX_JSON_BYTES = 1024 * 1024;
// Ruang untuk nama bidang dan pembatas multipart di luar filenya.
const MULTIPART_OVERHEAD_BYTES = 256 * 1024;

/** Membaca isi permintaan dan berhenti begitu melewati batas. */
async function readLimited(
  request: Request,
  maxBytes: number,
  message: string
): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () =>
    new AppError(ERROR_CODES.VALIDATION_ERROR, message, 413);
  if (Number(request.headers.get("content-length")) > maxBytes) {
    throw tooLarge();
  }
  // Panjang yang ditulis pengirim bisa tidak ada, jadi isinya tetap dihitung.
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readText(request: Request): Promise<string> {
  return new TextDecoder().decode(
    await readLimited(request, MAX_JSON_BYTES, "Data yang dikirim terlalu besar.")
  );
}

/** Pengganti request.json() yang membatasi ukuran. */
export async function readJson(request: Request): Promise<unknown> {
  return JSON.parse(await readText(request));
}

/** Pengganti request.formData() yang membatasi ukuran. */
export async function readForm(request: Request): Promise<FormData> {
  const body = await readLimited(
    request,
    MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES,
    "Ukuran file melebihi batas maksimum 20 MB."
  );
  return new Response(body, {
    headers: { "content-type": request.headers.get("content-type") ?? "" },
  }).formData();
}
