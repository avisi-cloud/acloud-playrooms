import { blankCreateForm } from '../../../../shared/utils';
import {
  describeStepChanges,
  describeStepsUsingDefaults,
  inputFieldsDifferentFromDefaults,
  stepsWithFields,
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
    expect(stepsOf({ ...defaults, Ephemeral: true } as never)).toEqual(['resources']);
  });

  it('keeps what When creating edits out of every step', () => {
    const defaults = { NoWait: false, WaitTimeout: '10m', ForceInstall: false };
    expect(
      stepsWithFields(
        inputFieldsDifferentFromDefaults(
          { NoWait: true, WaitTimeout: '30m', ForceInstall: true },
          defaults,
        ),
      ),
    ).toEqual([]);
  });

  it('says only what differs in each step, in plain words', () => {
    const form = {
      ...blankCreateForm('playhouse-demo'),
      exposure: 'tailscale' as const,
      ports: ['3000', '8080:80'],
      capabilities: 'minimal' as const,
      noWait: true,
      ephemeral: true,
    };
    expect(describeStepChanges('access', form, ['Exposure', 'Ports'])).toEqual([
      'Tailscale',
      'ports 3000 and 8080:80',
    ]);
    expect(describeStepChanges('safety', form, ['Capabilities'])).toEqual(['minimal capabilities']);
    expect(describeStepChanges('resources', form, ['Storage'])[0]).toContain(
      `${form.storage} disk`,
    );
    expect(describeStepChanges('resources', form, ['Ephemeral'])).toEqual([
      'home folder is wiped on restart',
    ]);
    expect(describeStepChanges('inside', form, ['Image'])).toEqual([]);
  });

  it('names the steps left at your defaults in the closing line of Review', () => {
    expect(describeStepsUsingDefaults([])).toBe('Everything else uses your defaults.');
    expect(describeStepsUsingDefaults(['Safety'])).toBe(
      'Safety and everything else use your defaults.',
    );
    expect(describeStepsUsingDefaults(['Size and files', 'Safety'])).toBe(
      'Size and files, Safety and everything else use your defaults.',
    );
  });
});
