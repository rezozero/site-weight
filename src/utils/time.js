// Waits of a measured run, which --check reuses so that a journey that passes
// the check performs the same way when measured.
export const SELECTOR_TIMEOUT_MS = 15000;
export const LINK_CLICK_TIMEOUT_MS = 10000;
export const NAVIGATION_TIMEOUT_MS = 5000;

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class StepTimeoutError extends Error {}

// Rejects when `promise` takes longer than `ms`. The late promise keeps
// running until the browser closes; Promise.race keeps its rejection handled.
export function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new StepTimeoutError(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
