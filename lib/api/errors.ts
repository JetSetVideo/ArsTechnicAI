/** Base API error with an HTTP status and optional machine-readable `code`. */
export class AppError extends Error {
  constructor(
    message: string,
    public statusCode: number = 500,
    public code?: string
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** 404 — named resource is missing. */
export class NotFoundError extends AppError {
  constructor(resource = 'Resource') {
    super(`${resource} not found`, 404, 'NOT_FOUND');
    this.name = 'NotFoundError';
  }
}

/** 403 — authenticated but not allowed. */
export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(message, 403, 'FORBIDDEN');
    this.name = 'ForbiddenError';
  }
}

/** 401 — missing or invalid credentials. */
export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(message, 401, 'UNAUTHORIZED');
    this.name = 'UnauthorizedError';
  }
}

/** 400 — request failed schema/business validation; optional field map. */
export class ValidationError extends AppError {
  constructor(
    message = 'Validation failed',
    public errors?: Record<string, string[]>
  ) {
    super(message, 400, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
  }
}

/** 409 — create/update collided with an existing resource. */
export class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super(message, 409, 'CONFLICT');
    this.name = 'ConflictError';
  }
}

/** 429 — caller exceeded a rate limit; may attach `retryAfter` seconds. */
export class RateLimitError extends AppError {
  constructor(retryAfterMs?: number) {
    super('Too many requests', 429, 'RATE_LIMIT');
    this.name = 'RateLimitError';
    if (retryAfterMs) {
      (this as Record<string, unknown>).retryAfter = Math.ceil(retryAfterMs / 1000);
    }
  }
}
