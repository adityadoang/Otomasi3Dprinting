const MAX_ATTEMPTS = 12;

function yearPrefix(kind: "ORD" | "QT"): string {
  return `${kind}-${new Date().getUTCFullYear()}-`;
}

function nextCode(prefix: string, latest: string | undefined): string {
  const last = Number.parseInt(latest?.slice(prefix.length) ?? "", 10);
  const next = Number.isInteger(last) && last > 0 ? last + 1 : 1;
  return `${prefix}${String(next).padStart(4, "0")}`;
}

/**
 * Menyimpan data dengan nomor urut berikutnya. Dua proses yang selesai
 * bersamaan bisa berebut nomor yang sama, jadi yang kalah mencoba lagi.
 */
export async function createWithNextCode<T>(
  kind: "ORD" | "QT",
  findLatest: (prefix: string) => Promise<string | undefined>,
  create: (code: string) => Promise<T>
): Promise<T> {
  const prefix = yearPrefix(kind);
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await create(nextCode(prefix, await findLatest(prefix)));
    } catch (err: unknown) {
      const taken = (err as { code?: unknown } | null)?.code === "P2002";
      if (!taken || attempt >= MAX_ATTEMPTS) {
        throw err;
      }
      // Jeda acak supaya yang berebut tidak bertabrakan lagi di nomor berikutnya.
      await new Promise((resolve) =>
        setTimeout(resolve, Math.random() * 25 * attempt)
      );
    }
  }
}
