import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, InternalError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { captureException } from "@/lib/monitoring/error-tracker";

export interface ApiSuccessResponse<T> {
  ok: true;
  data: T;
}

export interface ApiErrorResponse {
  ok: false;
  error: {
    code: string;
    message: string;
    category: string;
    details?: Record<string, unknown>;
  };
}

export function apiOk<T>(data: T, status = 200): NextResponse<ApiSuccessResponse<T>> {
  return NextResponse.json({ ok: true, data }, { status });
}

export function handleApiError(error: unknown): NextResponse<ApiErrorResponse> {
  // Rethrow Next.js internal dynamic-rendering / redirect / not-found control-flow errors
  if (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    ((error as { digest: string }).digest.startsWith("NEXT_") ||
      (error as { digest: string }).digest === "DYNAMIC_SERVER_USAGE" ||
      (error as { digest: string }).digest === "HANGING_PROMISE_REJECTION")
  ) {
    throw error;
  }

  if (error instanceof ZodError) {
    const validationErr = new ValidationError("Request validation failed", {
      issues: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return NextResponse.json(
      { ok: false, error: validationErr.toJSON() },
      { status: validationErr.statusCode },
    );
  }

  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      logger.error("Application error", {
        code: error.code,
        category: error.category,
        message: error.message,
      });
    } else {
      logger.warn("Client or upstream error", {
        code: error.code,
        category: error.category,
        statusCode: error.statusCode,
      });
    }

    const exposeDetailsInProd =
      error.category === "validation" ||
      error.code === "PLAN_UPGRADE_REQUIRED" ||
      error.code === "USAGE_LIMIT_REACHED" ||
      error.code === "RATE_LIMITED";

    return NextResponse.json(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          category: error.category,
          ...(error.details && (process.env.NODE_ENV !== "production" || exposeDetailsInProd)
            ? { details: error.details }
            : {}),
        },
      },
      { status: error.statusCode },
    );
  }

  logger.error("Unhandled API exception", { error });
  captureException(error, { source: "api_handler" });
  const internal = new InternalError();
  return NextResponse.json(
    { ok: false, error: internal.toJSON() },
    { status: internal.statusCode },
  );
}
