import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readForm, readJson } from "@/lib/api/body";
import { requireUser } from "@/lib/auth/current-user";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import {
  registerStoredModelFile,
  saveUploadedModelFile,
} from "@/lib/files/upload-file";
import { assertRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const registerSchema = z.object({
  stored_name: z.string().max(60),
  original_name: z.string().trim().min(1).max(255),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser();
    assertRateLimit(`upload:${user.id}`, "unggahan", 20);

    if (request.headers.get("content-type")?.startsWith("application/json")) {
      const parsed = registerSchema.safeParse(
        await readJson(request).catch(() => null)
      );
      if (!parsed.success) {
        return NextResponse.json(
          {
            error: {
              code: ERROR_CODES.VALIDATION_ERROR,
              message: "Data file yang diunggah tidak valid.",
            },
          },
          { status: 400 }
        );
      }
      const registered = await registerStoredModelFile(
        parsed.data.stored_name,
        parsed.data.original_name,
        user.id
      );
      return NextResponse.json(registered, { status: 201 });
    }

    const formData = await readForm(request);
    const fileEntry = formData.get("file");

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        {
          error: {
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Field 'file' wajib disertakan.",
          },
        },
        { status: 400 }
      );
    }

    const result = await saveUploadedModelFile(fileEntry, user.id);
    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
