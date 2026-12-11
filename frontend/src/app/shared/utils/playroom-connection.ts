export type PlayroomConnectionType =
  'tunnel' | 'tailscale' | 'nodeport' | 'loadbalancer' | 'unknown';

export interface PlayroomConnection {
  label: string;
  description: string;
  // PrimeIcons class; empty for unknown so no icon suggests a type.
  icon: string;
}

export const PLAYROOM_CONNECTIONS: Record<PlayroomConnectionType, PlayroomConnection> = {
  tunnel: {
    label: 'Port-forward tunnel',
    description: 'SSH goes through the Kubernetes API server; Connect sets it up.',
    icon: 'pi pi-arrow-right-arrow-left',
  },
  tailscale: {
    label: 'Tailscale',
    description: 'SSH uses the playroom’s address on your tailnet.',
    icon: 'pi pi-shield',
  },
  nodeport: {
    label: 'NodePort',
    description: 'SSH uses a port on a cluster node.',
    icon: 'pi pi-server',
  },
  loadbalancer: {
    label: 'Load balancer',
    description: 'SSH uses the load balancer’s hostname or IP.',
    icon: 'pi pi-sitemap',
  },
  unknown: { label: 'Not reported', description: '', icon: '' },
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

export function describeSshHost(sshHost: string | null | undefined) {
  const type = playroomConnectionType(sshHost);
  return {
    type,
    ...PLAYROOM_CONNECTIONS[type],
    copyableHost: type === 'tunnel' || !sshHost?.trim() ? null : sshHost,
  };
}
