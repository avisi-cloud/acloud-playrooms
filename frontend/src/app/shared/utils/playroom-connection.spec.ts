import {
  describeSshHost,
  PLAYROOM_CONNECTIONS,
  playroomConnectionType,
} from './playroom-connection';

describe('playroomConnectionType', () => {
  it.each([
    ['tunnel', 'tunnel'],
    ['1.2.3.4:30022', 'nodeport'],
    [':30022', 'nodeport'],
    ['2001:db8::1:30022', 'nodeport'],
    ['[2001:db8::1]:30022', 'nodeport'],
    ['demo.dummy.example.test', 'loadbalancer'],
    ['demo.example.ts.net', 'tailscale'],
    ['DEMO.Example.TS.NET', 'tailscale'],
    ['1.2.3.4', 'loadbalancer'],
    ['2001:db8::42', 'loadbalancer'],
    ['', 'unknown'],
    ['  ', 'unknown'],
    [undefined, 'unknown'],
    ['1.2.3.4:unassigned', 'unknown'],
  ])('classifies %s as %s', (sshHost, type) => {
    expect(playroomConnectionType(sshHost)).toBe(type);
  });
});

describe('PLAYROOM_CONNECTIONS', () => {
  it('gives every known connection type its own icon and unknown none', () => {
    const { unknown, ...known } = PLAYROOM_CONNECTIONS;
    const icons = Object.values(known).map(({ icon }) => icon);

    expect(icons.every((icon) => /^pi pi-[\w-]+$/.test(icon))).toBe(true);
    expect(new Set(icons).size).toBe(icons.length);
    expect(unknown.icon).toBe('');
  });
});

describe('describeSshHost', () => {
  it.each([
    ['demo.example.ts.net', 'tailscale', 'Tailscale', 'demo.example.ts.net'],
    ['1.2.3.4:30022', 'nodeport', 'NodePort', '1.2.3.4:30022'],
    [':30022', 'nodeport', 'NodePort', ':30022'],
    ['demo.example', 'loadbalancer', 'Load balancer', 'demo.example'],
    ['tunnel', 'tunnel', 'Port-forward tunnel', null],
    [' tunnel ', 'tunnel', 'Port-forward tunnel', null],
    ['', 'unknown', 'Not reported', null],
    ['  ', 'unknown', 'Not reported', null],
    [null, 'unknown', 'Not reported', null],
    [undefined, 'unknown', 'Not reported', null],
    [' demo.example ', 'loadbalancer', 'Load balancer', ' demo.example '],
    ['unreported/path', 'unknown', 'Not reported', 'unreported/path'],
  ])('describes %s without changing its reported value', (host, type, label, copyableHost) => {
    expect(describeSshHost(host)).toMatchObject({ type, label, copyableHost });
  });
});
