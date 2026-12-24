import { IdleStop, Playroom } from '../models/playroom';
import {
  describeIdleStop,
  describeIdleStopDetails,
  describeIdleStopOnCard,
  formatClockTime,
  formatCountdown,
  wasStoppedForBeingIdle,
} from './idle-stop';
import { statusLabel, statusTooltip } from './playroom-display';

/** Local times, so the specs read the same in every time zone. */
const now = new Date(2026, 11, 24, 15, 30).getTime();
const at = (hour: number, minute: number, day = 24): string =>
  new Date(2026, 11, day, hour, minute).toISOString();
const minutesFromNow = (minutes: number): string => new Date(now + minutes * 60_000).toISOString();

const idleStop = (extra: Partial<IdleStop>): IdleStop => ({
  state: 'on',
  timeout: '1h',
  lastActivity: null,
  lastReason: '',
  holdUntil: null,
  stopsAt: null,
  stoppedAt: null,
  ...extra,
});

const room = (extra: Partial<Playroom> = {}): Playroom =>
  ({ name: 'demo', status: 'ready', rawStatus: 'Ready', idleStop: null, ...extra }) as Playroom;

describe('formatClockTime', () => {
  it('shows only the clock for today, in 24 hours', () => {
    expect(formatClockTime(at(18, 0), now)).toBe('18:00');
    expect(formatClockTime(at(2, 5), now)).toBe('02:05');
  });

  it('adds the date when it is not today, like acloud', () => {
    expect(formatClockTime(at(9, 30, 25), now)).toBe('09:30 on Dec 25');
    expect(formatClockTime(at(23, 59, 23), now)).toBe('23:59 on Dec 23');
  });
});

describe('formatCountdown', () => {
  it.each([
    [40 * 60_000, '40m'],
    [60_000, '1m'],
    [30_000, '1m'],
    [60 * 60_000, '1h'],
    [80 * 60_000, '1h 20m'],
    [26 * 60 * 60_000, '26h'],
  ])('writes %i ms as %s', (milliseconds, text) => {
    expect(formatCountdown(milliseconds)).toBe(text);
  });
});

describe('describeIdleStopOnCard', () => {
  it('counts down to the stop of a running room', () => {
    const stopsAt = minutesFromNow(40);
    expect(describeIdleStopOnCard(room({ idleStop: idleStop({ stopsAt }) }), now)).toBe(
      'Stops in 40m if idle',
    );
  });

  it('counts down further as the page clock moves on', () => {
    const idle = idleStop({ stopsAt: minutesFromNow(40) });
    expect(describeIdleStopOnCard(room({ idleStop: idle }), now + 15 * 60_000)).toBe(
      'Stops in 25m if idle',
    );
  });

  it('says a room is about to stop once the stop time has passed', () => {
    const idle = idleStop({ stopsAt: minutesFromNow(-1) });
    expect(describeIdleStopOnCard(room({ idleStop: idle }), now)).toBe('Stops soon if idle');
  });

  it('says until when a hold keeps the room running, with the date when it is not today', () => {
    const today = at(18, 0);
    expect(
      describeIdleStopOnCard(
        room({ idleStop: idleStop({ holdUntil: today, stopsAt: today }) }),
        now,
      ),
    ).toBe('Kept running until 18:00');
    const tomorrow = at(18, 0, 25);
    expect(
      describeIdleStopOnCard(
        room({ idleStop: idleStop({ holdUntil: tomorrow, stopsAt: tomorrow }) }),
        now,
      ),
    ).toBe('Kept running until 18:00 on Dec 25');
  });

  it('counts down when the hold ends before the room would stop anyway', () => {
    const idle = idleStop({ holdUntil: minutesFromNow(10), stopsAt: minutesFromNow(50) });
    expect(describeIdleStopOnCard(room({ idleStop: idle }), now)).toBe('Stops in 50m if idle');
  });

  it('counts down when the hold has ended', () => {
    const idle = idleStop({ holdUntil: minutesFromNow(-5), stopsAt: minutesFromNow(20) });
    expect(describeIdleStopOnCard(room({ idleStop: idle }), now)).toBe('Stops in 20m if idle');
  });

  it('says idle stop is off, even when a hold was saved', () => {
    const idle = idleStop({ state: 'off', timeout: '', holdUntil: minutesFromNow(60) });
    expect(describeIdleStopOnCard(room({ idleStop: idle }), now)).toBe('Idle stop off');
  });

  it('asks for an update when the room never reports activity', () => {
    const idle = idleStop({ state: 'no-reporter' });
    expect(describeIdleStopOnCard(room({ idleStop: idle }), now)).toBe(
      "Doesn't stop when idle — update the room",
    );
  });

  it('says nothing for an unknown state, an unreported stop time or an older acloud', () => {
    expect(describeIdleStopOnCard(room({ idleStop: idleStop({ state: 'unknown' }) }), now)).toBe(
      null,
    );
    expect(describeIdleStopOnCard(room({ idleStop: idleStop({ stopsAt: null }) }), now)).toBe(null);
    expect(describeIdleStopOnCard(room({ idleStop: null }), now)).toBe(null);
  });

  it('says nothing for a room that is not running', () => {
    const idle = idleStop({ state: 'off' });
    for (const status of ['stopped', 'starting', 'failed'] as const) {
      expect(describeIdleStopOnCard(room({ status, idleStop: idle }), now)).toBe(null);
    }
  });
});

describe('a room stopped for being idle', () => {
  const stoppedIdle = room({
    status: 'stopped',
    rawStatus: 'Stopped',
    idleStop: idleStop({ stoppedAt: at(2, 13) }),
  });

  it('reads Stopped (idle) with the time in its tooltip', () => {
    expect(wasStoppedForBeingIdle(stoppedIdle)).toBe(true);
    expect(statusLabel(stoppedIdle)).toBe('Stopped (idle)');
    expect(statusTooltip(stoppedIdle, now)).toBe('Stopped for being idle at 02:13');
    expect(describeIdleStop(stoppedIdle, now)).toBe('Stopped for being idle at 02:13');
  });

  it('keeps a manual stop reading Stopped', () => {
    const manual = room({ status: 'stopped', rawStatus: 'Stopped', idleStop: idleStop({}) });
    expect(wasStoppedForBeingIdle(manual)).toBe(false);
    expect(statusLabel(manual)).toBe('Stopped');
    expect(describeIdleStop(manual, now)).toBe(null);
  });

  it('keeps a room from an older acloud reading Stopped', () => {
    const older = room({ status: 'stopped', rawStatus: 'Stopped', idleStop: null });
    expect(statusLabel(older)).toBe('Stopped');
  });

  it('does not call a running room idle-stopped, even if a stop time is left over', () => {
    const running = room({ idleStop: idleStop({ stoppedAt: at(2, 13) }) });
    expect(wasStoppedForBeingIdle(running)).toBe(false);
    expect(statusLabel(running)).toBe('Ready');
  });
});

describe('describeIdleStopDetails', () => {
  it('lists the timeout and the last activity with its reason', () => {
    const idle = idleStop({
      lastActivity: minutesFromNow(-12),
      lastReason: 'ssh',
      stopsAt: minutesFromNow(48),
    });
    expect(describeIdleStopDetails(room({ idleStop: idle }), now)).toEqual([
      { label: 'Idle stop', value: 'Stops after 1h without activity' },
      { label: 'Last activity', value: '12m ago, SSH' },
    ]);
  });

  it('names a coding agent as reported, and drops the reason when there is none', () => {
    const agent = idleStop({ lastActivity: minutesFromNow(-3), lastReason: 'claude' });
    expect(describeIdleStopDetails(room({ idleStop: agent }), now)[1].value).toBe('3m ago, claude');
    const unnamed = idleStop({ lastActivity: minutesFromNow(-3) });
    expect(describeIdleStopDetails(room({ idleStop: unnamed }), now)[1].value).toBe('3m ago');
  });

  it('keeps an unreported last activity unreported', () => {
    expect(describeIdleStopDetails(room({ idleStop: idleStop({}) }), now)[1]).toEqual({
      label: 'Last activity',
      value: 'Not reported',
    });
  });

  it('adds the hold while it lasts', () => {
    const idle = idleStop({ holdUntil: at(18, 0), stopsAt: at(18, 0) });
    expect(describeIdleStopDetails(room({ idleStop: idle }), now)).toContainEqual({
      label: 'Kept running until',
      value: '18:00',
    });
    const ended = idleStop({ holdUntil: minutesFromNow(-1) });
    expect(
      describeIdleStopDetails(room({ idleStop: ended }), now).map((row) => row.label),
    ).not.toContain('Kept running until');
  });

  it('says why a room does not stop', () => {
    expect(
      describeIdleStopDetails(room({ idleStop: idleStop({ state: 'off', timeout: '' }) }), now),
    ).toEqual([{ label: 'Idle stop', value: 'Off' }]);
    expect(
      describeIdleStopDetails(room({ idleStop: idleStop({ state: 'no-reporter' }) }), now),
    ).toEqual([{ label: 'Idle stop', value: "Doesn't stop when idle — update the room" }]);
    expect(
      describeIdleStopDetails(room({ idleStop: idleStop({ state: 'unknown' }) }), now),
    ).toEqual([{ label: 'Idle stop', value: 'Not reported' }]);
  });

  it('says when the room was stopped for being idle', () => {
    const stopped = room({
      status: 'stopped',
      idleStop: idleStop({ stoppedAt: at(2, 13) }),
    });
    expect(describeIdleStopDetails(stopped, now)).toEqual([
      { label: 'Idle stop', value: 'Stops after 1h without activity' },
      { label: 'Stopped for being idle', value: '02:13' },
    ]);
  });

  it('shows no rows for an acloud that reports no idle stop', () => {
    expect(describeIdleStopDetails(room({ idleStop: null }), now)).toEqual([]);
  });
});
