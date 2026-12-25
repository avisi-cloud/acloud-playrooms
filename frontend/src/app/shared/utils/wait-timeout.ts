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

export const DONT_WAIT = 'none';
const WAIT_CHOICE_MINUTES = [5, 10, 20, 30];

export interface WaitChoice {
  /** `none`, or the value sent as the wait timeout, such as `10m`. */
  value: string;
  label: string;
}

/** Don't wait, or up to 5, 10, 20 or 30 minutes; a timeout from your defaults that is not among them stays a choice, in its place. */
export function waitChoices(waitTimeout: string): WaitChoice[] {
  const choices: WaitChoice[] = WAIT_CHOICE_MINUTES.map((minutes) => ({
    value: `${minutes}m`,
    label: `Up to ${minutes} min`,
  }));
  const kept = waitTimeout.trim();
  if (kept && !choices.some((choice) => choice.value === kept)) {
    const minutes = waitTimeoutMinutes(kept);
    const keptChoice = { value: kept, label: `Up to ${describeWaitTimeout(kept)}` };
    const index =
      minutes === null
        ? choices.length
        : choices.findIndex((choice) => (waitTimeoutMinutes(choice.value) ?? 0) > minutes);
    choices.splice(index === -1 ? choices.length : index, 0, keptChoice);
  }
  return [{ value: DONT_WAIT, label: "Don't wait" }, ...choices];
}
