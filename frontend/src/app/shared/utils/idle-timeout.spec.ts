import { idleTimeoutLabel, idleTimeoutProblem, sameIdleTimeout } from './idle-timeout';

describe('Idle timeout', () => {
  it.each([undefined, 'off', '15m', '1.5h', '1h30m', ' 2h ', '20m30s', '+900s', '15m1µs'])(
    'accepts %s',
    (timeout) => expect(idleTimeoutProblem(timeout)).toBe(''),
  );

  it.each(['14m59.999999999s', '-1h', '0'])('rejects %s as too short', (timeout) =>
    expect(idleTimeoutProblem(timeout)).toContain('at least 15 minutes'),
  );

  it.each(['', 'OFF', '1', '1d', '1h extra', '1h 30m', '2562048h'])(
    'rejects %s as an invalid duration',
    (timeout) => expect(idleTimeoutProblem(timeout)).toContain('Enter a duration'),
  );

  it('recognises equivalent durations and labels presets', () => {
    expect(sameIdleTimeout('60m', '1h')).toBe(true);
    expect(sameIdleTimeout('1h1ns', '1h')).toBe(false);
    expect(sameIdleTimeout('soon', 'off')).toBe(false);
    expect(idleTimeoutLabel('60m')).toBe('1 hour');
    expect(idleTimeoutLabel('off')).toBe('Never');
    expect(idleTimeoutLabel('90m')).toBe('90m');
  });
});
