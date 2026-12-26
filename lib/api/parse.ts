import { z } from "zod";
import { readJson } from "@/lib/api/body";
import { AppError, ERROR_CODES } from "@/lib/errors";

export function parseId(id: string): string {
  if (!z.string().uuid().safeParse(id).success) {
    throw new AppError(ERROR_CODES.NOT_FOUND, "Data tidak ditemukan.", 404);
  }
  return id;
}

export async function parseBody<S extends z.ZodTypeAny>(
  request: Request,
  schema: S
): Promise<z.infer<S>> {
  const parsed = schema.safeParse(await readJson(request).catch(() => null));
  if (!parsed.success) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      parsed.error.issues[0]?.message ?? "Data yang dikirim tidak valid.",
      400
    );
  }
  return parsed.data;
}
