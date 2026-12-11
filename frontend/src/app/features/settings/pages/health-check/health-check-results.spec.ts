import type { HealthCheck } from '../../../../core/services/wails-api';
import { describeHealthChecks } from './health-check-results';

describe('copied health check results', () => {
  const check = (fields: Partial<HealthCheck>): HealthCheck =>
    ({
      Key: 'acloud',
      Name: 'acloud',
      Status: 'passed',
      Explanation: '',
      Fix: '',
      Command: '',
      Action: '',
      ...fields,
    }) as HealthCheck;

  it('lists every check with its fix and command', () => {
    expect(
      describeHealthChecks(
        [
          check({ Explanation: 'acloud 0.40.0 at /bin/acloud.' }),
          check({
            Key: 'editor',
            Name: 'Editor',
            Status: 'failed',
            Explanation: 'No extension.',
            Fix: 'Install it.',
            Command: 'code --install-extension x',
          }),
        ],
        '1.2.3',
      ),
    ).toBe(
      [
        'Acloud Playrooms health check (app 1.2.3)',
        '[passed] acloud: acloud 0.40.0 at /bin/acloud.',
        '[failed] Editor: No extension.',
        '  Fix: Install it.',
        '  Command: code --install-extension x',
      ].join('\n'),
    );
  });

  it('says the app version is not reported when it could not be read', () => {
    expect(describeHealthChecks([], '')).toBe('Acloud Playrooms health check (app Not reported)');
  });
});
