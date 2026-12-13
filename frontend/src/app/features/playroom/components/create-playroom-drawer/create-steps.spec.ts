import { blankCreateForm } from '../../../../shared/utils';
import {
  describeStepChanges,
  describeStepsUsingDefaults,
  describeWaitTimeout,
  inputFieldsDifferentFromDefaults,
  steppedWaitTimeout,
  stepsWithFields,
  waitTimeoutMinutes,
} from './create-steps';

describe('create steps', () => {
  it('names only the steps whose inputs differ from your defaults', () => {
    const defaults = { Storage: '20Gi', Ports: [], Capabilities: '', Image: 'a' };
    const stepsOf = (input: typeof defaults) =>
      stepsWithFields(inputFieldsDifferentFromDefaults(input, defaults));
    expect(stepsOf({ ...defaults })).toEqual([]);
    expect(stepsOf({ ...defaults, Storage: '40Gi' })).toEqual(['resources']);
    expect(stepsOf({ ...defaults, Ports: ['3000'] as never, Capabilities: 'minimal' })).toEqual([
      'access',
      'safety',
    ]);
    expect(stepsOf({ ...defaults, Image: 'b' })).toEqual(['inside']);
  });

  it('says only what differs in each step, in plain words', () => {
    const form = {
      ...blankCreateForm('playhouse-demo'),
      exposure: 'tailscale' as const,
      ports: ['3000', '8080:80'],
      capabilities: 'minimal' as const,
      noWait: true,
    };
    expect(describeStepChanges('access', form, ['Exposure', 'Ports'])).toEqual([
      'Tailscale',
      'ports 3000 and 8080:80',
    ]);
    expect(describeStepChanges('safety', form, ['Capabilities', 'NoWait'])).toEqual([
      'minimal capabilities',
      "doesn't wait",
    ]);
    expect(describeStepChanges('resources', form, ['Storage'])[0]).toContain(
      `${form.storage} disk`,
    );
    expect(describeStepChanges('inside', form, ['Image'])).toEqual([]);
  });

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

  it('names the steps left at your defaults in the closing line of Review', () => {
    expect(describeStepsUsingDefaults([])).toBe('Everything else uses your defaults.');
    expect(describeStepsUsingDefaults(['Safety'])).toBe(
      'Safety and everything else use your defaults.',
    );
    expect(describeStepsUsingDefaults(['Resources', 'Safety'])).toBe(
      'Resources, Safety and everything else use your defaults.',
    );
  });
});
