import { NextRequest, NextResponse } from "next/server";
import { ERROR_CODES, toErrorResponse } from "@/lib/errors";
import { MAX_UPLOAD_BYTES, saveUploadedModelFile } from "@/lib/files/upload-file";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES + 4096) {
        return NextResponse.json(
          {
            error: {
              code: ERROR_CODES.UNSUPPORTED_FORMAT,
              message: "Ukuran file melebihi batas maksimum 20 MB.",
            },
          },
          { status: 400 }
        );
      }
    }

    const formData = await request.formData();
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

    const result = await saveUploadedModelFile(fileEntry);
    return NextResponse.json(result, { status: 201 });
  } catch (err: unknown) {
    const { body, status } = toErrorResponse(err);
    return NextResponse.json(body, { status });
  }
}
