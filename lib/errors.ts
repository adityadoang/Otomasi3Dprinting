export const ERROR_CODES = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  NOT_FOUND: "NOT_FOUND",
  INVALID_STATE: "INVALID_STATE",
  SLOT_CONFLICT: "SLOT_CONFLICT",
  INSUFFICIENT_STOCK: "INSUFFICIENT_STOCK",
  UNSUPPORTED_FORMAT: "UNSUPPORTED_FORMAT",
  AGENT_FAILED: "AGENT_FAILED",
  DB_UNAVAILABLE: "DB_UNAVAILABLE",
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

  const message =
    err instanceof Error ? err.message : "Terjadi kesalahan pada server.";
  return {
    status: 500,
    body: {
      error: {
        code: ERROR_CODES.DB_UNAVAILABLE,
        message,
      },
    },
  };
}
