import type { UpdateChannelEntry } from '../../core/services/wails-api';

export interface UpdateChannelOption {
  name: string;
  /** The version the channel follows and whether it can be installed, for the option's second line. */
  meta: string;
}

function describeAvailability(available: boolean | null | undefined): string {
  if (available === true) return 'available';
  if (available === false) return 'not available';
  return 'availability not reported';
}

export function toUpdateChannelOptions(
  channels: readonly UpdateChannelEntry[],
): UpdateChannelOption[] {
  return channels.map((channel) => ({
    name: channel.name,
    meta: `${channel.kubernetesClusterVersion || 'version not reported'} · ${describeAvailability(channel.available)}`,
  }));
}
