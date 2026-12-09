import { describePlayhouseStatus } from './playhouse-status';

describe('describePlayhouseStatus', () => {
  it.each([
    ['running', 'starting', 'DONE', 'Running', 'success', false],
    ['stopped', 'stopping', 'DONE', 'Stopped', 'secondary', false],
    ['stopped', 'starting', 'DONE', 'Starting', 'warn', true],
    ['starting', 'starting', 'DONE', 'Starting', 'warn', true],
    ['stopping', 'starting', 'DONE', 'Starting', 'warn', true],
    ['running', 'stopping', 'DONE', 'Stopping', 'warn', true],
    ['starting', 'stopping', 'DONE', 'Stopping', 'warn', true],
    ['stopping', 'stopping', 'DONE', 'Stopping', 'warn', true],
    ['', 'starting', 'ACCEPTED', 'Provisioning', 'warn', true],
    ['new', 'starting', 'OIDC_PROVISIONED', 'Provisioning', 'warn', true],
    ['provisioning', 'starting', 'CLUSTER_PROVISIONED', 'Provisioning', 'warn', true],
    ['provisioned', 'starting', 'INITIAL_NODE_POOLS_PROVISIONED', 'Provisioning', 'warn', true],
    ['starting', 'starting', 'INITIAL_ADDONS_PROVISIONED', 'Provisioning', 'warn', true],
    ['running', 'starting', 'INITIAL_ADDONS_PROVISIONED', 'Provisioning', 'warn', true],
    ['provisioning', 'starting', 'DONE', 'Provisioning', 'warn', true],
    ['provisioned', 'starting', 'DONE', 'Starting', 'warn', true],
    ['provisioned', 'starting', 'UNKNOWN', 'provisioned', 'secondary', false],
    ['running', 'starting', 'UPDATE_ACCEPTED', 'Updating', 'warn', true],
    ['stopped', 'stopping', 'UPDATE_PUSHED', 'Updating', 'warn', true],
    ['running', 'stopping', 'UPDATE_PUSHED', 'Stopping', 'warn', true],
    ['failed', 'starting', 'ACCEPTED', 'Failed', 'danger', false],
    ['running', 'starting', 'UNKNOWN', 'Running', 'success', false],
    ['running', 'starting', 'NEW_PHASE', 'running', 'secondary', false],
    ['running', 'new-target', 'DONE', 'running', 'secondary', false],
    ['running', 'deleting', 'DONE', 'running', 'secondary', false],
    ['stopped', 'starting', 'ACCEPTED', 'stopped', 'secondary', false],
    ['provisioning', 'stopping', 'CLUSTER_PROVISIONED', 'provisioning', 'secondary', false],
    ['provisioning', 'stopping', 'DONE', 'provisioning', 'secondary', false],
    ['provisioning', 'starting', 'UPDATE_ACCEPTED', 'provisioning', 'secondary', false],
    ['New-State', 'starting', 'ACCEPTED', 'New-State', 'secondary', false],
    ['New-State', 'starting', 'UPDATE_PUSHED', 'New-State', 'secondary', false],
    ['New-State', 'starting', 'DONE', 'New-State', 'secondary', false],
    ['', 'starting', 'DONE', 'Not reported', 'secondary', false],
  ])(
    'maps %s / %s / %s to %s',
    (status, desiredStatus, provisionStatus, label, severity, transitioning) => {
      expect(describePlayhouseStatus({ status, desiredStatus, provisionStatus })).toEqual({
        label,
        severity,
        transitioning,
      });
    },
  );

  it.each([
    ['running', 'Running', 'success', false],
    ['stopped', 'Stopped', 'secondary', false],
    ['starting', 'Starting', 'warn', true],
    ['stopping', 'Stopping', 'warn', true],
    ['provisioning', 'Provisioning', 'warn', true],
    ['failed', 'Failed', 'danger', false],
    ['unknown', 'unknown', 'secondary', false],
    ['', 'Not reported', 'secondary', false],
  ])('maps a list entry with status %s to %s', (status, label, severity, transitioning) => {
    expect(describePlayhouseStatus({ status })).toEqual({ label, severity, transitioning });
  });
});
