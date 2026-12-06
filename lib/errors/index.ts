export type ErrorCategory =
  | "authentication"
  | "authorization"
  | "validation"
  | "not_found"
  | "conflict"
  | "provider"
  | "rate_limit"
  | "network"
  | "transfer"
  | "internal";

export interface SerializedAppError {
  code: string;
  message: string;
  category: ErrorCategory;
  details?: Record<string, unknown>;
}

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly category: ErrorCategory;
  public readonly details?: Record<string, unknown>;
  public readonly isOperational: boolean;

  constructor(options: {
    code: string;
    message: string;
    statusCode: number;
    category: ErrorCategory;
    details?: Record<string, unknown>;
    isOperational?: boolean;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = this.constructor.name;
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.category = options.category;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
  }

  toJSON(): SerializedAppError {
    return {
      code: this.code,
      message: this.message,
      category: this.category,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export class AuthenticationError extends AppError {
  constructor(message = "Authentication required", code = "UNAUTHENTICATED") {
    super({
      code,
      message,
      statusCode: 401,
      category: "authentication",
    });
  }
}

export class AuthorizationError extends AppError {
  constructor(message = "You do not have permission to access this resource", code = "FORBIDDEN") {
    super({
      code,
      message,
      statusCode: 403,
      category: "authorization",
    });
  }
}

export class ValidationError extends AppError {
  constructor(
    message = "Invalid request input",
    details?: Record<string, unknown>,
    code = "VALIDATION_ERROR",
  ) {
    super({
      code,
      message,
      statusCode: 400,
      category: "validation",
      details,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Resource not found", code = "NOT_FOUND") {
    super({
      code,
      message,
      statusCode: 404,
      category: "not_found",
    });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict", code = "CONFLICT") {
    super({
      code,
      message,
      statusCode: 409,
      category: "conflict",
    });
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Too many requests", retryAfterSeconds?: number) {
    super({
      code: "RATE_LIMITED",
      message,
      statusCode: 429,
      category: "rate_limit",
      ...(retryAfterSeconds !== undefined ? { details: { retryAfterSeconds } } : {}),
    });
  }
}

export class EntitlementError extends AppError {
  constructor(
    message: string,
    details: {
      feature: string;
      currentPlan: string;
      upgradeRecommended?: boolean;
    },
  ) {
    super({
      code: "PLAN_UPGRADE_REQUIRED",
      message,
      statusCode: 403,
      category: "authorization",
      details: {
        ...details,
        upgradeRecommended: details.upgradeRecommended ?? true,
      },
    });
  }
}

export class UsageLimitError extends AppError {
  constructor(
    message: string,
    details: {
      metric: string;
      currentUsage: number;
      limit: number;
      resetAt?: string | null;
      upgradeRecommended?: boolean;
    },
  ) {
    super({
      code: "USAGE_LIMIT_REACHED",
      message,
      statusCode: 429,
      category: "rate_limit",
      details: {
        ...details,
        upgradeRecommended: details.upgradeRecommended ?? true,
      },
    });
  }
}

export class ProviderError extends AppError {
  constructor(
    message = "Storage provider request failed",
    options?: {
      code?: string;
      statusCode?: number;
      details?: Record<string, unknown>;
      cause?: unknown;
    },
  ) {
    super({
      code: options?.code ?? "PROVIDER_ERROR",
      message,
      statusCode: options?.statusCode ?? 502,
      category: "provider",
      details: options?.details,
      cause: options?.cause,
    });
  }
}

export class NetworkError extends AppError {
  constructor(message = "Network error communicating with upstream service", cause?: unknown) {
    super({
      code: "NETWORK_ERROR",
      message,
      statusCode: 502,
      category: "network",
      cause,
    });
  }
}

export class TransferError extends AppError {
  constructor(
    message = "File transfer failed",
    details?: Record<string, unknown>,
    cause?: unknown,
  ) {
    super({
      code: "TRANSFER_ERROR",
      message,
      statusCode: 500,
      category: "transfer",
      details,
      cause,
    });
  }
}

export class InternalError extends AppError {
  constructor(message = "An unexpected internal error occurred", cause?: unknown) {
    super({
      code: "INTERNAL_ERROR",
      message,
      statusCode: 500,
      category: "internal",
      isOperational: false,
      cause,
    });
  }
}
