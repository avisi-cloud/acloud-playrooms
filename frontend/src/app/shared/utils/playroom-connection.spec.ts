import { playroomConnectionType } from './playroom-connection';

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
