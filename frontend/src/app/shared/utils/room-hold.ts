import { Playroom } from '../models/playroom';
import { formatClockTime } from './idle-stop';

/** What `acloud playroom hold --for` takes: a length, or `off` to clear the hold. */
export const HOLD_OFF = 'off';

/** The hold lengths offered, in hours; acloud accepts up to 24h. */
export type HoldDuration = '2h' | '4h' | '8h' | '24h';
export type HoldRequest = HoldDuration | typeof HOLD_OFF;

export const HOLD_CHOICES: readonly { duration: HoldDuration; label: string }[] = [
  { duration: '2h', label: '2 hours' },
  { duration: '4h', label: '4 hours' },
  { duration: '8h', label: '8 hours' },
  { duration: '24h', label: 'Until tomorrow (24h)' },
];

export const HOLD_ALPHA_HINT =
  'Playroom hold is in alpha in acloud; it may change between releases.';

const MILLISECONDS_PER_HOUR = 3_600_000;

/** Whether a hold is keeping the room running right now. */
export function isHeld(room: Playroom, now: number): boolean {
  const holdUntil = room.idleStop?.holdUntil;
  return !!holdUntil && new Date(holdUntil).getTime() > now;
}

export interface HoldMenuEntry {
  action: 'choose' | 'clear';
  label: string;
  disabled: boolean;
  /** Why it is disabled, or that it is alpha; shown as the item's tooltip. */
  hint: string;
}

export interface HoldSupport {
  Available: boolean;
  Hint: string;
}

/**
 * The hold entries of a room's menu. A hold only matters for a running room; the entries wait
 * until the acloud features are known, and say which acloud they need when it is too old.
 */
export function describeHoldMenu(
  room: Playroom,
  support: HoldSupport | null,
  now: number,
): HoldMenuEntry[] {
  if (room.status !== 'ready' || support === null) return [];
  if (!support.Available) {
    return [{ action: 'choose', label: 'Keep running…', disabled: true, hint: support.Hint }];
  }
  if (room.idleStop === null) return [];
  const entries: HoldMenuEntry[] = [
    { action: 'choose', label: 'Keep running…', disabled: false, hint: HOLD_ALPHA_HINT },
  ];
  if (isHeld(room, now)) {
    entries.push({
      action: 'clear',
      label: 'Stop keeping running',
      disabled: false,
      hint: HOLD_ALPHA_HINT,
    });
  }
  return entries;
}

function holdDurationInMilliseconds(duration: HoldDuration): number {
  return Number.parseInt(duration, 10) * MILLISECONDS_PER_HOUR;
}

export interface HoldOutcome {
  message: string;
  tone: 'ok' | 'warn';
}

/**
 * The toast after `playroom hold`, in acloud's words. `roomBefore` says whether idle stop was
 * off, `roomAfter` is the room as listed after the hold, when it could be read again.
 */
export function describeHoldOutcome(
  request: HoldRequest,
  roomBefore: Playroom,
  roomAfter: Playroom | null,
  now: number,
): HoldOutcome {
  const { name } = roomBefore;
  if (request === HOLD_OFF) return { message: `Cleared the hold on "${name}".`, tone: 'ok' };
  if (roomBefore.idleStop?.state === 'off') {
    return {
      message: `Idle stop is off for "${name}", so the hold is saved but changes nothing in the playhouse.`,
      tone: 'warn',
    };
  }
  const listedHoldUntil = roomAfter?.idleStop?.holdUntil ?? null;
  const holdUntil =
    listedHoldUntil ?? new Date(now + holdDurationInMilliseconds(request)).toISOString();
  return {
    message: `Holding "${name}" until ${formatClockTime(holdUntil, now)}. If it is idle then, it stops right away.`,
    tone: 'ok',
  };
}
