import { listingToRoom } from './playroom-mappers';
import {
  forwardedPortUrl,
  hasTailnetHost,
  sshAlias,
  showsStartupProgress,
  statusIconClass,
  statusTooltip,
} from './playroom-display';

describe('status icon and tooltip', () => {
  it.each([
    ['ready', 'pi pi-check-circle'],
    ['creating', 'pi pi-spinner pi-spin'],
    ['starting', 'pi pi-spinner pi-spin'],
    ['deleting', 'pi pi-spinner pi-spin'],
    ['stopped', 'pi pi-pause-circle'],
    ['failed', 'pi pi-exclamation-triangle'],
    ['no-host', 'pi pi-exclamation-circle'],
    ['unknown', 'pi pi-question-circle'],
  ] as const)('gives %s the icon %s', (status, icon) => {
    expect(statusIconClass(status)).toBe(icon);
  });

  it.each([
    ['Ready', 'Running · host assigned'],
    ['Pending', 'Provisioning · waiting for readiness. Reported status: Pending'],
    ['Creating', 'Provisioning · waiting for readiness'],
    ['ImagePullBackOff', 'Provisioning failed. Reported status: ImagePullBackOff'],
    ['NotReady', 'Running · SSH address not yet assigned. Reported status: NotReady'],
    ['Hibernating', 'Status not recognised — still watching'],
  ])('describes a room reported as %s', (status, tooltip) => {
    expect(statusTooltip(listingToRoom({ Status: status }, 'ph'))).toBe(tooltip);
  });
});

describe('room connection shortcuts', () => {
  it('uses one SSH alias rule for every room name', () => {
    expect(sshAlias('api-development')).toBe('playroom-api-development');
  });

  it('links only reported tailnet hosts using the exposed port', () => {
    const room = listingToRoom({ SSHHost: 'demo.example.ts.net' }, 'ph');
    expect(hasTailnetHost(room)).toBe(true);
    expect(forwardedPortUrl(room, 80)).toBe('http://demo.example.ts.net:80');
    for (const port of [0, -1, 65536, 1.5]) expect(forwardedPortUrl(room, port)).toBe('');
    for (const host of [
      '',
      '127.0.0.1:30022',
      'demo.example.test',
      'demo.ts.net.evil.test',
      'https://demo.ts.net',
      'demo.ts.net/path',
    ]) {
      expect(forwardedPortUrl({ ...room, host }, 3000)).toBe('');
    }
  });
});

describe('startup progress', () => {
  it.each([
    ['creating', true],
    ['starting', true],
    ['ready', false],
    ['stopped', false],
    ['failed', false],
    ['deleting', false],
    ['no-host', false],
    ['unknown', false],
  ] as const)('shows progress for %s: %s', (status, expected) => {
    expect(showsStartupProgress(status)).toBe(expected);
  });
});
