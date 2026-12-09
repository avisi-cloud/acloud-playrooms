export type PlayroomConnectionType =
  'tunnel' | 'tailscale' | 'nodeport' | 'loadbalancer' | 'unknown';

export const PLAYROOM_CONNECTIONS: Record<
  PlayroomConnectionType,
  { label: string; description: string }
> = {
  tunnel: {
    label: 'Port-forward tunnel',
    description: 'SSH goes through the Kubernetes API server; Connect sets it up.',
  },
  tailscale: {
    label: 'Tailscale',
    description: 'SSH uses the playroom’s address on your tailnet.',
  },
  nodeport: {
    label: 'NodePort',
    description: 'SSH uses a port on a cluster node.',
  },
  loadbalancer: {
    label: 'Load balancer',
    description: 'SSH uses the load balancer’s hostname or IP.',
  },
  unknown: { label: 'Not reported', description: '' },
};

function isIpv6Address(host: string): boolean {
  return /^[\da-f:.]+$/i.test(host) && host.includes(':') && URL.canParse(`http://[${host}]`);
}

// An acloud connectivity field would replace this inference from the SSH host.
export function playroomConnectionType(sshHost: string | null | undefined): PlayroomConnectionType {
  const host = sshHost?.trim() ?? '';
  if (!host) return 'unknown';
  if (host === 'tunnel') return 'tunnel';
  // Tailscale rooms get a MagicDNS name from the Tailscale load balancer class.
  if (/\.ts\.net$/i.test(host)) return 'tailscale';
  if (/^[\w.-]+$/.test(host) || isIpv6Address(host)) return 'loadbalancer';

  const endpoint = /^(.*):(\d{1,5})$/.exec(host);
  if (endpoint) {
    const [, address, port] = endpoint;
    const unbracketedAddress = address.replace(/^\[(.*)\]$/, '$1');
    if (
      Number(port) > 0 &&
      Number(port) <= 65535 &&
      (/^[\w.-]*$/.test(address) || isIpv6Address(unbracketedAddress))
    ) {
      return 'nodeport';
    }
  }
  return 'unknown';
}
