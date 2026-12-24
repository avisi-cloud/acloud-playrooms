import { IdleStop, Playroom } from '../models/playroom';
import { formatTimeSince } from './format-age';

const MILLISECONDS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;

const monthAndDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

/** Wording shared by the card, the status chip and the details, so each state reads one way. */
export const IDLE_STOP_OFF_TEXT = 'Idle stop off';
export const IDLE_STOP_NO_REPORTER_TEXT = "Doesn't stop when idle — update the room";
export const STOPPED_IDLE_STATUS_LABEL = 'Stopped (idle)';

/** The time on the Mac's clock, with the date when it is not today ("15:04 on Jan 2"), like acloud. */
export function formatClockTime(iso: string, now: number): string {
  const time = new Date(iso);
  const clock = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  return time.toDateString() === new Date(now).toDateString()
    ? clock
    : `${clock} on ${monthAndDay.format(time)}`;
}

/** "40m" or "1h 20m", rounded up so a countdown never shows 0m while the room still runs. */
export function formatCountdown(milliseconds: number): string {
  const minutes = Math.ceil(milliseconds / MILLISECONDS_PER_MINUTE);
  if (minutes < MINUTES_PER_HOUR) return `${minutes}m`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const restMinutes = minutes % MINUTES_PER_HOUR;
  return restMinutes ? `${hours}h ${restMinutes}m` : `${hours}h`;
}

function isInTheFuture(iso: string | null, now: number): iso is string {
  return iso !== null && new Date(iso).getTime() > now;
}

/** Same rule as acloud's IDLE STOP column: the hold only counts while it is what decides the stop. */
function holdThatDecidesTheStop(idle: IdleStop, now: number): string | null {
  if (!isInTheFuture(idle.holdUntil, now) || idle.stopsAt === null) return null;
  return new Date(idle.holdUntil).getTime() === new Date(idle.stopsAt).getTime()
    ? idle.holdUntil
    : null;
}

/** The quiet line under a Ready room's status; null when there is nothing to say. */
export function describeIdleStopOnCard(room: Playroom, now: number): string | null {
  const idle = room.idleStop;
  if (room.status !== 'ready' || idle === null) return null;
  if (idle.state === 'off') return IDLE_STOP_OFF_TEXT;
  if (idle.state === 'no-reporter') return IDLE_STOP_NO_REPORTER_TEXT;
  if (idle.state !== 'on' || idle.stopsAt === null) return null;
  const heldUntil = holdThatDecidesTheStop(idle, now);
  if (heldUntil) return `Kept running until ${formatClockTime(heldUntil, now)}`;
  const untilStop = new Date(idle.stopsAt).getTime() - now;
  return untilStop > 0 ? `Stops in ${formatCountdown(untilStop)} if idle` : 'Stops soon if idle';
}

/** Whether acloud stopped this room for being idle, not a person. */
export function wasStoppedForBeingIdle(room: Playroom): boolean {
  return room.status === 'stopped' && room.idleStop?.stoppedAt != null;
}

/** The status chip's tooltip for a room stopped for being idle; null for any other room. */
export function describeIdleStop(room: Playroom, now: number): string | null {
  const stoppedAt = room.idleStop?.stoppedAt;
  return wasStoppedForBeingIdle(room) && stoppedAt
    ? `Stopped for being idle at ${formatClockTime(stoppedAt, now)}`
    : null;
}

export interface IdleStopDetailRow {
  label: string;
  value: string;
}

/** Last activity as acloud reports its reason: "12m ago, SSH". */
function describeLastActivity(lastActivity: string, reason: string, now: number): string {
  const ago = formatTimeSince(Math.max(0, now - new Date(lastActivity).getTime()) / 1000);
  const reasonText = reason === 'ssh' ? 'SSH' : reason;
  return reasonText ? `${ago}, ${reasonText}` : ago;
}

function describeIdleStopSummary(room: Playroom): string {
  const idle = room.idleStop;
  if (idle?.state === 'off') return 'Off';
  if (idle?.state === 'no-reporter') return IDLE_STOP_NO_REPORTER_TEXT;
  if (idle?.state === 'on') {
    return idle.timeout ? `Stops after ${idle.timeout} without activity` : 'On';
  }
  return 'Not reported';
}

/** The rows of the "Idle stop" part of the room details; empty for an acloud that reports none. */
export function describeIdleStopDetails(room: Playroom, now: number): IdleStopDetailRow[] {
  const idle = room.idleStop;
  if (idle === null) return [];
  const rows: IdleStopDetailRow[] = [{ label: 'Idle stop', value: describeIdleStopSummary(room) }];
  if (idle.state === 'on' && room.status === 'ready') {
    rows.push({
      label: 'Last activity',
      value: idle.lastActivity
        ? describeLastActivity(idle.lastActivity, idle.lastReason, now)
        : 'Not reported',
    });
  }
  if (isInTheFuture(idle.holdUntil, now)) {
    rows.push({ label: 'Kept running until', value: formatClockTime(idle.holdUntil, now) });
  }
  if (wasStoppedForBeingIdle(room) && idle.stoppedAt) {
    rows.push({ label: 'Stopped for being idle', value: formatClockTime(idle.stoppedAt, now) });
  }
  return rows;
}
