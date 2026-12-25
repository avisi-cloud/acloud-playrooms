import {
  describeWaitTimeout,
  steppedWaitTimeout,
  waitChoices,
  waitTimeoutMinutes,
} from './wait-timeout';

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

describe('waitChoices', () => {
  const values = (waitTimeout: string) => waitChoices(waitTimeout).map((choice) => choice.value);

  it("offers Don't wait and up to 5, 10, 20 or 30 minutes", () => {
    expect(values('10m')).toEqual(['none', '5m', '10m', '20m', '30m']);
    expect(waitChoices('10m')[0].label).toBe("Don't wait");
    expect(waitChoices('10m')[2].label).toBe('Up to 10 min');
  });

  it('keeps a value from your defaults that is not in the list, in order', () => {
    expect(values('15m')).toEqual(['none', '5m', '10m', '15m', '20m', '30m']);
    expect(values('1h')).toEqual(['none', '5m', '10m', '20m', '30m', '1h']);
    expect(waitChoices('1h').at(-1)?.label).toBe('Up to 60 min');
  });

  it('keeps a value it cannot read as typed, last', () => {
    expect(values('90s').at(-1)).toBe('90s');
    expect(waitChoices('90s').at(-1)?.label).toBe('Up to 90s');
  });

  it('adds nothing for an empty value', () => {
    expect(values('')).toEqual(['none', '5m', '10m', '20m', '30m']);
  });
});
