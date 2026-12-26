import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/current-user";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { assertCanReadFile } from "@/lib/files/access";
import { contentTypeFor, openFile } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ name: string }> }
) {
  try {
    const user = await requireUser();
    const { name } = await context.params;
    await assertCanReadFile(user, name);
    const file = await openFile(name);
    if (!file) {
      throw new AppError(ERROR_CODES.NOT_FOUND, "File tidak ditemukan.", 404);
    }
    return new Response(file, {
      headers: {
        "Content-Type": contentTypeFor(name),
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
