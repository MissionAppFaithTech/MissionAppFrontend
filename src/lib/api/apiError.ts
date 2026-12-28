/** Error thrown by browser → BFF calls, carrying field errors for forms. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fieldErrors: Record<string, string> = {},
    /** Stable backend error code (`E_*`, backend ADR-0034), when known. */
    public code?: string,
    /** Seconds until it makes sense to try again, when the API sent them. */
    public retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
