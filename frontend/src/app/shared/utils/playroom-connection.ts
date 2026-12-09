export type PlayroomConnectionType = 'tunnel' | 'nodeport' | 'loadbalancer' | 'unknown';

export const PLAYROOM_CONNECTIONS: Record<
  PlayroomConnectionType,
  { label: string; description: string }
> = {
  tunnel: {
    label: 'Tunnel (Tailscale)',
    description: 'SSH uses a tunnel over Tailscale.',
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
