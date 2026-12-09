const statuses = {
  running: { label: 'Running', severity: 'success', transitioning: false },
  stopped: { label: 'Stopped', severity: 'secondary', transitioning: false },
  provisioning: { label: 'Provisioning', severity: 'warn', transitioning: true },
  starting: { label: 'Starting', severity: 'warn', transitioning: true },
  stopping: { label: 'Stopping', severity: 'warn', transitioning: true },
  updating: { label: 'Updating', severity: 'warn', transitioning: true },
  failed: { label: 'Failed', severity: 'danger', transitioning: false },
} as const;

export type PlayhouseStatus =
  | (typeof statuses)[keyof typeof statuses]
  | { label: string; severity: 'secondary'; transitioning: false };

interface ClusterStatusFields {
  status: string;
  desiredStatus?: string;
  provisionStatus?: string;
}

const provisioningPhases = [
  'ACCEPTED',
  'OIDC_PROVISIONED',
  'CLUSTER_PROVISIONED',
  'INITIAL_NODE_POOLS_PROVISIONED',
  'INITIAL_ADDONS_PROVISIONED',
] as const;

export function describePlayhouseStatus({
  status,
  desiredStatus = '',
  provisionStatus = '',
}: ClusterStatusFields): PlayhouseStatus {
  if (status === 'failed') return statuses.failed;

  const raw: PlayhouseStatus = {
    label: status || 'Not reported',
    severity: 'secondary',
    transitioning: false,
  };
  if (desiredStatus !== '' && desiredStatus !== 'starting' && desiredStatus !== 'stopping') {
    return raw;
  }

  if (provisioningPhases.some((phase) => phase === provisionStatus)) {
    return desiredStatus !== 'stopping' &&
      ['', 'new', 'provisioning', 'provisioned', 'starting', 'running'].includes(status)
      ? statuses.provisioning
      : raw;
  }

  const updating = provisionStatus === 'UPDATE_ACCEPTED' || provisionStatus === 'UPDATE_PUSHED';
  if (!updating && !['', 'UNKNOWN', 'DONE'].includes(provisionStatus)) return raw;

  switch (status) {
    case 'running':
      if (desiredStatus === 'stopping') return statuses.stopping;
      return updating ? statuses.updating : statuses.running;
    case 'stopped':
      if (desiredStatus === 'starting') return statuses.starting;
      return updating ? statuses.updating : statuses.stopped;
    case 'starting':
      return desiredStatus === 'stopping' ? statuses.stopping : statuses.starting;
    case 'stopping':
      return desiredStatus === 'starting' ? statuses.starting : statuses.stopping;
    case 'provisioning':
      return !updating && desiredStatus !== 'stopping' ? statuses.provisioning : raw;
    case 'provisioned':
      return provisionStatus === 'DONE' && desiredStatus === 'starting' ? statuses.starting : raw;
    default:
      return raw;
  }
}
