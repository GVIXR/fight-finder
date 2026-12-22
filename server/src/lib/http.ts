import type { ZodTypeAny, z } from 'zod';

/** Typed HTTP error. Caught by the error handler and mapped to a status code. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/** Parse unknown request data with a zod schema; 400 with readable issues on failure. */
export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `${i.path.length ? i.path.join('.') + ': ' : ''}${i.message}`)
      .join('; ');
    throw new HttpError(400, issues || 'validation failed');
  }
  return result.data as z.infer<S>;
}