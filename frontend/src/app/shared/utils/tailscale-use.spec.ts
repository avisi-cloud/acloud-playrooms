import { listingToRoom } from './playroom-mappers';
import { tailscaleUseInPlayhouse } from './tailscale-use';

describe('Tailscale use in the selected playhouse', () => {
  const tailnet = listingToRoom({ Name: 'a', SSHHost: 'a.example.ts.net' }, 'ph');
  const nodePort = listingToRoom({ Name: 'b', SSHHost: '203.0.113.5:30022' }, 'ph');
  const stopped = listingToRoom({ Name: 'c', SSHHost: '' }, 'ph');

  it('counts a reported tailnet host as proof', () => {
    expect(tailscaleUseInPlayhouse('ph', 'ph', [nodePort, tailnet])).toBe('used');
  });

  it('says not used only when rooms report other hosts', () => {
    expect(tailscaleUseInPlayhouse('ph', 'ph', [nodePort, stopped])).toBe('not-used');
  });

  it('leaves it not reported without hosts, rooms or a matching listing', () => {
    expect(tailscaleUseInPlayhouse('ph', 'ph', [stopped])).toBe('not-reported');
    expect(tailscaleUseInPlayhouse('ph', 'ph', [])).toBe('not-reported');
    expect(tailscaleUseInPlayhouse('ph', 'other', [nodePort])).toBe('not-reported');
    expect(tailscaleUseInPlayhouse('', null, [])).toBe('not-reported');
  });
});
