import { IDLE_TIMEOUT_OFF, IDLE_TIMEOUT_PRESETS } from '../data/playroom-options';
import type { Playroom } from '../models/playroom';

const NANOSECONDS_PER_SECOND = 1_000_000_000n;
const NANOSECONDS_PER_MINUTE = 60n * NANOSECONDS_PER_SECOND;
const MIN_IDLE_TIMEOUT = 15n * NANOSECONDS_PER_MINUTE;
const MAX_GO_DURATION = 2n ** 63n - 1n;

const NANOSECONDS_PER_UNIT = {
  ns: 1n,
  us: 1_000n,
  µs: 1_000n,
  μs: 1_000n,
  ms: 1_000_000n,
  s: NANOSECONDS_PER_SECOND,
  m: NANOSECONDS_PER_MINUTE,
  h: 60n * NANOSECONDS_PER_MINUTE,
};
type DurationUnit = keyof typeof NANOSECONDS_PER_UNIT;

export function idleTimeoutNanoseconds(timeout: string): bigint | undefined {
  const duration = timeout.trim();
  const sign = duration.startsWith('-') ? -1n : 1n;
  const unsigned = duration.replace(/^[+-]/, '');
  if (unsigned === '0') return 0n;

  const parts = /(?:(\d+)(?:\.(\d*))?|\.(\d+))(ns|us|µs|μs|ms|s|m|h)/gy;
  let length = 0;
  let nanoseconds = 0n;
  for (const part of unsigned.matchAll(parts)) {
    const [, whole = '0', fractionAfterWhole, fractionOnly, unit] = part;
    const fraction = (fractionAfterWhole ?? fractionOnly ?? '').slice(0, 19);
    const unitNanoseconds = NANOSECONDS_PER_UNIT[unit as DurationUnit];
    nanoseconds += BigInt(whole) * unitNanoseconds;
    if (fraction)
      nanoseconds += (BigInt(fraction) * unitNanoseconds) / 10n ** BigInt(fraction.length);
    length += part[0].length;
  }
  if (!length || length !== unsigned.length || nanoseconds > MAX_GO_DURATION) return undefined;
  return sign * nanoseconds;
}

export function idleTimeoutProblem(timeout: string | undefined): string {
  if (timeout === undefined || timeout.trim() === IDLE_TIMEOUT_OFF) return '';
  const duration = idleTimeoutNanoseconds(timeout);
  if (duration === undefined) return 'Enter a duration like 90m or 1h30m, or choose Never.';
  return duration < MIN_IDLE_TIMEOUT ? 'Choose at least 15 minutes, or choose Never.' : '';
}

export function sameIdleTimeout(first: string, second: string): boolean {
  if (first.trim() === second.trim()) return true;
  const firstDuration = idleTimeoutNanoseconds(first);
  return firstDuration !== undefined && firstDuration === idleTimeoutNanoseconds(second);
}

export function idleTimeoutLabel(timeout: string): string {
  return (
    IDLE_TIMEOUT_PRESETS.find((preset) => sameIdleTimeout(timeout, preset.value))?.label ??
    timeout.trim()
  );
}

export function reportedIdleTimeout(room: Playroom): string | undefined {
  if (room.ephemeral) return undefined;
  const idle = room.idleStop;
  // Acloud lists both explicitly off and never configured as off.
  return idle?.timeout || (idle?.state === 'off' && !room.outdated ? IDLE_TIMEOUT_OFF : undefined);
}

export function changedIdleTimeout(
  room: Playroom,
  proposed: string | undefined,
): string | undefined {
  const timeout = proposed?.trim();
  if (room.ephemeral || !timeout) return undefined;
  const current = reportedIdleTimeout(room);
  return current && sameIdleTimeout(current, timeout) ? undefined : timeout;
}
