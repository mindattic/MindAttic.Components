export interface BackoffOptions {
  /** The delay before the first retry. */
  readonly initialMs: number;
  /** The cap on any one delay. */
  readonly maxMs: number;
  /** The growth factor per attempt. */
  readonly multiplier: number;
  /** The fraction of each delay that is randomized, 0 to 1 (0.3 means 70% to 130%). */
  readonly jitter: number;
  /** Retries before giving up (the connection goes down); Infinity never gives up. */
  readonly maxAttempts: number;
}

export const DEFAULT_BACKOFF: BackoffOptions = {
  initialMs: 250,
  maxMs: 10_000,
  multiplier: 2,
  jitter: 0.3,
  maxAttempts: Number.POSITIVE_INFINITY,
};

/** The delay before retry `attempt` (1-based): capped exponential growth with symmetric jitter. */
export function backoffDelay(attempt: number, options: BackoffOptions = DEFAULT_BACKOFF, random: () => number = Math.random): number {
  const base = Math.min(options.maxMs, options.initialMs * options.multiplier ** Math.max(0, attempt - 1));
  const jitter = Math.min(1, Math.max(0, options.jitter));
  const delay = base * (1 - jitter + 2 * jitter * random());
  return Math.round(Math.min(options.maxMs, Math.max(0, delay)));
}
