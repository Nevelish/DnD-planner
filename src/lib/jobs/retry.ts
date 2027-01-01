// When work for another service (Discord, a push service) fails, should it
// be tried again later? Inside a background job the answer decides whether
// the queue retries it; elsewhere (a Discord button, a test message) the
// caller just carries on as before. Plain code, so retry.test.ts checks it.

import { AsyncLocalStorage } from "node:async_hooks";

/** Thrown inside a job when the failure might pass: the queue retries it. */
export class TryAgainLater extends Error {
  override name = "TryAgainLater";
}

const running = new AsyncLocalStorage<{ job: string }>();

/** Runs `work` as the job `name`, so failures in it can ask for a retry. */
export function runAsJob<T>(name: string, work: () => Promise<T>): Promise<T> {
  return running.run({ job: name }, work);
}

/** The job this code is running as, if any. */
export const currentJob = () => running.getStore()?.job ?? null;

/**
 * Whether an HTTP answer is worth trying again: the service was down or
 * busy (5xx), asked us to slow down (429), or timed out (408). Anything
 * else (a deleted message, a missing permission, a bad request) will fail
 * the same way next time.
 */
export const worthRetrying = (status: number) => status >= 500 || status === 429 || status === 408;

/**
 * Call where a request failed in a way that might pass. Inside a job it
 * throws, and the queue tries the job again later; outside one it returns,
 * and the caller carries on as if the request had simply failed.
 */
export function retryLaterIfInJob(what: string): void {
  if (currentJob()) throw new TryAgainLater(what);
}
