import { toUpdateChannelOptions } from './update-channel-options';

describe('toUpdateChannelOptions', () => {
  it('shows the followed version and whether the channel is available', () => {
    expect(
      toUpdateChannelOptions([
        { name: 'regular', available: true, kubernetesClusterVersion: 'v1.34.1' },
        { name: 'rapid', available: false, kubernetesClusterVersion: 'v1.36.0' },
      ]),
    ).toEqual([
      { name: 'regular', meta: 'v1.34.1 · available' },
      { name: 'rapid', meta: 'v1.36.0 · not available' },
    ]);
  });

  it('says so when acloud reports neither version nor availability', () => {
    expect(
      toUpdateChannelOptions([
        { name: 'stable', available: null, kubernetesClusterVersion: '' },
      ] as never),
    ).toEqual([{ name: 'stable', meta: 'version not reported · availability not reported' }]);
  });
});
