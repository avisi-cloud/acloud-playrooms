const WAIT_TIMEOUT_STEP_MINUTES = 5;
const WAIT_TIMEOUT_MAXIMUM_MINUTES = 120;

/** Whole minutes of a plain `20m` or `1h` style value; anything else is not stepped. */
export function waitTimeoutMinutes(waitTimeout: string): number | null {
  const match = /^(?:(\d+)h)?(?:(\d+)m)?$/.exec(waitTimeout.trim());
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);
}

/** The next multiple of five minutes up or down, kept between five minutes and two hours. */
export function steppedWaitTimeout(waitTimeout: string, direction: 1 | -1): string | null {
  const minutes = waitTimeoutMinutes(waitTimeout);
  if (minutes === null) return null;
  const stepped =
    direction === 1
      ? (Math.floor(minutes / WAIT_TIMEOUT_STEP_MINUTES) + 1) * WAIT_TIMEOUT_STEP_MINUTES
      : (Math.ceil(minutes / WAIT_TIMEOUT_STEP_MINUTES) - 1) * WAIT_TIMEOUT_STEP_MINUTES;
  const limited = Math.min(
    WAIT_TIMEOUT_MAXIMUM_MINUTES,
    Math.max(WAIT_TIMEOUT_STEP_MINUTES, stepped),
  );
  return `${limited}m`;
}

/** "10 min" for a value that steps, the value itself otherwise. */
export function describeWaitTimeout(waitTimeout: string): string {
  const minutes = waitTimeoutMinutes(waitTimeout);
  return minutes === null ? waitTimeout : `${minutes} min`;
}
