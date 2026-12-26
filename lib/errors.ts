export const ERROR_CODES = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  NOT_FOUND: "NOT_FOUND",
  INVALID_STATE: "INVALID_STATE",
  SLOT_CONFLICT: "SLOT_CONFLICT",
  INSUFFICIENT_STOCK: "INSUFFICIENT_STOCK",
  UNSUPPORTED_FORMAT: "UNSUPPORTED_FORMAT",
  AGENT_FAILED: "AGENT_FAILED",
  DB_UNAVAILABLE: "DB_UNAVAILABLE",
  INTERNAL_ERROR: "INTERNAL_ERROR",
  STORAGE_UNAVAILABLE: "STORAGE_UNAVAILABLE",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  RATE_LIMITED: "RATE_LIMITED",
  PAYMENT_UNAVAILABLE: "PAYMENT_UNAVAILABLE",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class UnsupportedFormatError extends AppError {
  constructor(
    message = "Format file 3D tidak dikenali atau melebihi batas ukuran.",
    details?: Record<string, unknown>
  ) {
    super(ERROR_CODES.UNSUPPORTED_FORMAT, message, 400, details);
    this.name = "UnsupportedFormatError";
  }
}

const OPAQUE_MESSAGES = new Set([
  "",
  "<none>",
  "none",
  "null",
  "undefined",
  "[object object]",
]);

type ApiErrorLike = {
  name?: unknown;
  message?: unknown;
  statusCode?: unknown;
  url?: unknown;
  responseBody?: unknown;
  isRetryable?: unknown;
};

export function isOpaqueErrorMessage(msg: string): boolean {
  return OPAQUE_MESSAGES.has(msg.trim().toLowerCase());
}

function safeExtractHost(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
  try {
    return new URL(rawUrl).host;
  } catch {
    return null;
  }
}

function extractBodyDetail(rawBody: unknown): string | null {
  if (typeof rawBody !== "string") return null;
  const trimmed = rawBody.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: { message?: unknown; code?: unknown; type?: unknown } | string;
      detail?: unknown;
      message?: unknown;
    };
    const candidates: unknown[] = [
      typeof parsed.error === "object" && parsed.error !== null
        ? parsed.error.message
        : parsed.error,
      parsed.detail,
      parsed.message,
    ];
    for (const c of candidates) {
      if (typeof c === "string" && !isOpaqueErrorMessage(c)) {
        return c.trim().slice(0, 200);
      }
    }
    if (
      typeof parsed.error === "object" &&
      parsed.error !== null &&
      typeof parsed.error.code === "string" &&
      !isOpaqueErrorMessage(parsed.error.code)
    ) {
      return parsed.error.code.trim().slice(0, 120);
    }
  } catch {
    if (!isOpaqueErrorMessage(trimmed)) {
      return trimmed.replace(/\s+/g, " ").slice(0, 200);
    }
  }
  return null;
}

function formatUpstreamStatus(rawStatus: unknown): number {
  if (typeof rawStatus !== "number" || !Number.isFinite(rawStatus)) {
    return 502;
  }
  if (
    rawStatus === 400 ||
    rawStatus === 401 ||
    rawStatus === 403 ||
    rawStatus === 404 ||
    rawStatus === 429 ||
    rawStatus === 502 ||
    rawStatus === 503 ||
    rawStatus === 504
  ) {
    return rawStatus;
  }
  if (rawStatus >= 500 && rawStatus <= 599) return 502;
  return 502;
}

export function formatProviderError(err: unknown): {
  status: number;
  message: string;
} | null {
  if (!err || typeof err !== "object") return null;
  const apiErr = err as ApiErrorLike;
  const rawMessage = typeof apiErr.message === "string" ? apiErr.message.trim() : "";
  const hasApiShape =
    typeof apiErr.statusCode === "number" ||
    typeof apiErr.url === "string" ||
    typeof apiErr.responseBody === "string" ||
    apiErr.name === "AI_APICallError";

  if (!hasApiShape && !isOpaqueErrorMessage(rawMessage)) {
    return null;
  }

  const host = safeExtractHost(apiErr.url);
  const statusCode =
    typeof apiErr.statusCode === "number" ? apiErr.statusCode : null;
  const bodyDetail = extractBodyDetail(apiErr.responseBody);
  const detail =
    bodyDetail ??
    (!isOpaqueErrorMessage(rawMessage)
      ? rawMessage.slice(0, 200)
      : "respons error tidak berisi detail dari server");

  const sourceLabel = host ? `Provider LLM (${host})` : "Provider LLM";
  const statusLabel = statusCode !== null ? ` (HTTP ${statusCode})` : "";
  return {
    status: formatUpstreamStatus(statusCode),
    message: `${sourceLabel} mengembalikan error${statusLabel}: ${detail}. Coba ulangi beberapa saat lagi atau ganti model lewat menu "API Key LLM".`,
  };
}

function isInvalidTextError(err: unknown): boolean {
  return (
    err instanceof Error &&
    /invalid byte sequence for encoding|unsupported Unicode escape|22P05|22021/.test(
      err.message
    )
  );
}

export function toErrorResponse(err: unknown): {
  body: { error: { code: ErrorCode; message: string; details?: Record<string, unknown> } };
  status: number;
} {
  if (err instanceof AppError) {
    return {
      status: err.statusCode,
      body: {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      },
    };
  }

  // Body yang bukan JSON, atau teks dengan karakter NUL yang ditolak PostgreSQL.
  if (err instanceof SyntaxError || isInvalidTextError(err)) {
    return {
      status: 400,
      body: {
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: "Data yang dikirim tidak valid.",
        },
      },
    };
  }

  // P2034: transaksi Serializable kalah balapan dengan transaksi lain.
  if ((err as { code?: unknown } | null)?.code === "P2034") {
    return {
      status: 409,
      body: {
        error: {
          code: ERROR_CODES.INVALID_STATE,
          message: "Data baru saja berubah. Muat ulang lalu coba lagi.",
        },
      },
    };
  }

  const upstream = formatProviderError(err);
  if (upstream) {
    return {
      status: upstream.status,
      body: {
        error: {
          code: ERROR_CODES.AGENT_FAILED,
          message: upstream.message,
        },
      },
    };
  }

  // Detailnya hanya untuk log server, tidak pernah dikirim ke pengguna.
  console.error("[API]", err);
  return {
    status: 500,
    body: {
      error: {
        code: ERROR_CODES.INTERNAL_ERROR,
        message: "Terjadi kesalahan di server. Coba lagi beberapa saat lagi.",
      },
    },
  };
}
