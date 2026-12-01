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
