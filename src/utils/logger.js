export function logProgress(message) {
  console.log(`[journey] ${message}`);
}

// For output modes that keep stdout for their result.
export function logProgressToStderr(message) {
  console.error(`[journey] ${message}`);
}

export function warnProgress(message) {
  console.warn(message);
}
