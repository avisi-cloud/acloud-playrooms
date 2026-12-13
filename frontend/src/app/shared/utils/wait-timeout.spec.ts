import { describeWaitTimeout, steppedWaitTimeout, waitTimeoutMinutes } from './wait-timeout';

describe('wait timeout', () => {
  it('steps the wait timeout by five minutes within limits', () => {
    expect(waitTimeoutMinutes('20m')).toBe(20);
    expect(waitTimeoutMinutes('1h30m')).toBe(90);
    expect(waitTimeoutMinutes('45s')).toBeNull();
    expect(steppedWaitTimeout('20m', 1)).toBe('25m');
    expect(steppedWaitTimeout('22m', 1)).toBe('25m');
    expect(steppedWaitTimeout('22m', -1)).toBe('20m');
    expect(steppedWaitTimeout('5m', -1)).toBe('5m');
    expect(steppedWaitTimeout('2h', 1)).toBe('120m');
    expect(steppedWaitTimeout('45s', 1)).toBeNull();
    expect(describeWaitTimeout('10m')).toBe('10 min');
    expect(describeWaitTimeout('45s')).toBe('45s');
  });
});
