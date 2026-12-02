// Retry helpers for model calls (kept free of SDK imports so they are easy to test).

export function isBusyError(err: unknown): boolean {
  const m = err instanceof Error ? err.message : String(err);
  return /503|UNAVAILABLE|overloaded|high demand|try again|429|RESOURCE_EXHAUSTED/i.test(m) && !/per day|daily|billing/i.test(m);
}

export function isQuotaError(err: unknown): boolean {
  const m = err instanceof Error ? err.message : String(err);
  return /429|RESOURCE_EXHAUSTED|quota/i.test(m);
}

/** Retries short "busy / rate limited" errors with a pause (about 1.5 s then 4 s). */
export async function withBusyRetry<T>(call: () => Promise<T>): Promise<T> {
  const waits = [1500, 4000];
  for (let i = 0; ; i++) {
    try {
      return await call();
    } catch (err) {
      if (i >= waits.length || !isBusyError(err)) throw err;
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}
