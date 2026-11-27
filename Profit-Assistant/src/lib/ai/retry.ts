/** HTTP statuses Gemini returns for temporary problems (overload, rate limit, server error). */
const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);

/** Error names thrown when a request is cut off by its timeout. */
const TIMEOUT_ERROR_NAMES = new Set(["AbortError", "TimeoutError"]);

/** Whether an AI call failed for a temporary reason (overload, rate limit, timeout) and is worth retrying. */
export function isTransientAiError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { status, name } = error as { status?: unknown; name?: unknown };
  if (typeof status === "number") return TRANSIENT_STATUSES.has(status);
  return typeof name === "string" && TIMEOUT_ERROR_NAMES.has(name);
}

export interface RetryOptions {
  attempts: number;
  /** Delay before the 2nd attempt; doubles after each failure. */
  baseDelayMs: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs `task`, retrying only transient AI errors. Other errors are thrown immediately. */
export async function withRetry<T>(
  task: () => Promise<T>,
  { attempts, baseDelayMs, sleep = defaultSleep }: RetryOptions,
): Promise<T> {
  let delay = baseDelayMs;
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= attempts || !isTransientAiError(error)) throw error;
      await sleep(delay);
      delay *= 2;
    }
  }
}
