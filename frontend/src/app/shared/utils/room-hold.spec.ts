import { IdleStop, Playroom } from '../models/playroom';
import { describeError } from './cli-error';
import { HOLD_CHOICES, describeHoldMenu, describeHoldOutcome, isHeld } from './room-hold';

const now = new Date(2026, 11, 24, 15, 30).getTime();
const minutesFromNow = (minutes: number): string => new Date(now + minutes * 60_000).toISOString();

const idleStop = (extra: Partial<IdleStop> = {}): IdleStop => ({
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
  ({ name: 'demo', status: 'ready', idleStop: idleStop(), ...extra }) as Playroom;

const available = { Available: true, Hint: '' };

describe('the hold choices', () => {
  it('offer 2, 4 and 8 hours and until tomorrow, none above acloud’s 24 hours', () => {
    expect(HOLD_CHOICES.map((choice) => choice.duration)).toEqual(['2h', '4h', '8h', '24h']);
    expect(HOLD_CHOICES.map((choice) => choice.label)).toEqual([
      '2 hours',
      '4 hours',
      '8 hours',
      'Until tomorrow (24h)',
    ]);
  });
});

describe('isHeld', () => {
  it('is true only while the hold is in the future', () => {
    expect(isHeld(room({ idleStop: idleStop({ holdUntil: minutesFromNow(30) }) }), now)).toBe(true);
    expect(isHeld(room({ idleStop: idleStop({ holdUntil: minutesFromNow(-1) }) }), now)).toBe(
      false,
    );
    expect(isHeld(room(), now)).toBe(false);
    expect(isHeld(room({ idleStop: null }), now)).toBe(false);
  });
});

describe('describeHoldMenu', () => {
  it('offers Keep running… for a running room', () => {
    expect(describeHoldMenu(room(), available, now)).toEqual([
      expect.objectContaining({ action: 'choose', label: 'Keep running…', disabled: false }),
    ]);
  });

  it('adds Stop keeping running while a hold is active', () => {
    const held = room({ idleStop: idleStop({ holdUntil: minutesFromNow(30) }) });
    expect(describeHoldMenu(held, available, now).map((entry) => entry.label)).toEqual([
      'Keep running…',
      'Stop keeping running',
    ]);
  });

  it('marks it alpha in the tooltip', () => {
    expect(describeHoldMenu(room(), available, now)[0].hint).toContain('alpha');
  });

  it('shows it disabled with the acloud it needs when acloud is too old', () => {
    const tooOld = { Available: false, Hint: 'Needs acloud 0.42.0-beta.3 or later' };
    expect(describeHoldMenu(room({ idleStop: null }), tooOld, now)).toEqual([
      {
        action: 'choose',
        label: 'Keep running…',
        disabled: true,
        hint: 'Needs acloud 0.42.0-beta.3 or later',
      },
    ]);
  });

  it('offers nothing before the features are known, for a room that is not running, or without idle stop data', () => {
    expect(describeHoldMenu(room(), null, now)).toEqual([]);
    for (const status of ['stopped', 'starting', 'failed'] as const) {
      expect(describeHoldMenu(room({ status }), available, now)).toEqual([]);
    }
    expect(describeHoldMenu(room({ idleStop: null }), available, now)).toEqual([]);
  });
});

describe('describeHoldOutcome', () => {
  it('says until when, from the listed hold', () => {
    const until = new Date(2026, 11, 24, 18, 0).toISOString();
    const after = room({ idleStop: idleStop({ holdUntil: until }) });
    expect(describeHoldOutcome('4h', room(), after, now)).toEqual({
      message: 'Holding "demo" until 18:00. If it is idle then, it stops right away.',
      tone: 'ok',
    });
  });

  it('counts from the chosen length when the list could not be read again', () => {
    expect(describeHoldOutcome('2h', room(), null, now).message).toBe(
      'Holding "demo" until 17:30. If it is idle then, it stops right away.',
    );
    expect(describeHoldOutcome('24h', room(), null, now).message).toBe(
      'Holding "demo" until 15:30 on Dec 25. If it is idle then, it stops right away.',
    );
  });

  it('says the hold is saved but changes nothing while idle stop is off', () => {
    const off = room({ idleStop: idleStop({ state: 'off' }) });
    expect(describeHoldOutcome('2h', off, off, now)).toEqual({
      message:
        'Idle stop is off for "demo", so the hold is saved but changes nothing in the playhouse.',
      tone: 'warn',
    });
  });

  it('words every outcome so a toast shows it whole, not cut at a semicolon', () => {
    const off = room({ idleStop: idleStop({ state: 'off' }) });
    for (const message of [
      describeHoldOutcome('2h', off, off, now).message,
      describeHoldOutcome('2h', room(), null, now).message,
      describeHoldOutcome('off', room(), null, now).message,
    ]) {
      expect(describeError(message)).toBe(message);
    }
  });

  it('says the hold was cleared, also while idle stop is off', () => {
    const off = room({ idleStop: idleStop({ state: 'off' }) });
    expect(describeHoldOutcome('off', off, off, now)).toEqual({
      message: 'Cleared the hold on "demo".',
      tone: 'ok',
    });
  });
});
