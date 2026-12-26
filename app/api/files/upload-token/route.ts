import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextRequest, NextResponse } from "next/server";
import { readJson } from "@/lib/api/body";
import { requireUser } from "@/lib/auth/current-user";
import { AppError, ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { MAX_UPLOAD_BYTES } from "@/lib/files/limits";
import { isValidStoredName, toBlobPathname } from "@/lib/storage";
import { assertRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Memberi token sekali pakai agar browser mengunggah langsung ke Vercel Blob,
 * karena body request ke function Vercel dibatasi 4,5 MB.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireUser();
    assertRateLimit(`upload:${user.id}`, "unggahan", 20);
    const result = await handleUpload({
      body: (await readJson(request)) as HandleUploadBody,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const name = pathname.split("/").pop() ?? "";
        if (
          pathname !== toBlobPathname(name) ||
          !isValidStoredName(name) ||
          !/\.(stl|obj)$/.test(name)
        ) {
          throw new AppError(
            ERROR_CODES.UNSUPPORTED_FORMAT,
            "Format file tidak didukung. Gunakan file .stl atau .obj.",
            400
          );
        }
        return {
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    });
    return NextResponse.json(result);
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
