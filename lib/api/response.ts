import type { NextApiResponse } from 'next';

/** Shape returned by success helpers (`ok` / `created`). */
export interface ApiSuccessBody<T> {
  success: true;
  data: T;
}

/** Shape returned by `paginated`. */
export interface ApiPaginatedBody<T> {
  success: true;
  data: T[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

/** Shape returned by `errorResponse`. */
export interface ApiErrorBody {
  success: false;
  error: {
    message: string;
    code?: string;
    errors?: Record<string, string[]>;
  };
}

/** 200 + `{ success: true, data }`. */
export function ok<T>(res: NextApiResponse, data: T): void {
  res.status(200).json({ success: true, data } satisfies ApiSuccessBody<T>);
}

/** 201 + `{ success: true, data }`. */
export function created<T>(res: NextApiResponse, data: T): void {
  res.status(201).json({ success: true, data } satisfies ApiSuccessBody<T>);
}

/** 204 with empty body. */
export function noContent(res: NextApiResponse): void {
  res.status(204).end();
}

/** 200 + data array and pagination meta (totalPages / hasNext / hasPrev). */
export function paginated<T>(
  res: NextApiResponse,
  data: T[],
  meta: { page: number; pageSize: number; total: number }
): void {
  res.status(200).json({
    success: true,
    data,
    meta: {
      ...meta,
      totalPages: Math.ceil(meta.total / meta.pageSize),
      hasNext: meta.page * meta.pageSize < meta.total,
      hasPrev: meta.page > 1,
    },
  } satisfies ApiPaginatedBody<T>);
}

/** Status + `{ success: false, error: { message, code?, errors? } }`. */
export function errorResponse(
  res: NextApiResponse,
  statusCode: number,
  message: string,
  code?: string,
  errors?: Record<string, string[]>
): void {
  res.status(statusCode).json({
    success: false,
    error: { message, code, errors },
  } satisfies ApiErrorBody);
}
