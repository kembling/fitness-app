/**
 * HttpError – an Error that also carries an HTTP status code.
 *
 * Route handlers simply `throw new HttpError(404, 'Plan not found')`;
 * the central error handler (middleware/errorHandler.ts) turns it into
 *   HTTP 404  { "error": "Plan not found" }
 */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: Record<string, string>, // per-field validation messages
  ) {
    super(message);
    this.name = 'HttpError';
  }
}
