import { describe, expect, it } from 'vitest';
import { compareClusterVersions, describePlayhouseUpgrade } from './playhouse-upgrade';

function cluster(
  version: string,
  channelVersion: string,
  options: { available?: boolean | null; autoUpgrade?: boolean | null; channel?: boolean } = {},
) {
  return {
    version,
    autoUpgrade: options.autoUpgrade ?? null,
    updateChannel:
      options.channel === false
        ? null
        : {
            name: 'stable',
            available: options.available === undefined ? true : options.available,
            kubernetesClusterVersion: channelVersion,
          },
  };
}

describe('compareClusterVersions', () => {
  it('orders by major, minor and patch numbers', () => {
    expect(compareClusterVersions('v1.34.1', 'v1.34.2')).toBe(-1);
    expect(compareClusterVersions('v1.35.0', 'v1.34.9')).toBe(1);
    expect(compareClusterVersions('v1.9.0', 'v1.10.0')).toBe(-1);
    expect(compareClusterVersions('v1.34.1', 'v1.34.1')).toBe(0);
  });

  it('orders the AME build number after the dash', () => {
    expect(compareClusterVersions('v1.34.1-ame.0', 'v1.34.1-ame.1')).toBe(-1);
    expect(compareClusterVersions('v1.34.1-ame.10', 'v1.34.1-ame.9')).toBe(1);
  });

  it('puts a plain release after its pre-release', () => {
    expect(compareClusterVersions('v1.34.1', 'v1.34.1-ame.0')).toBe(1);
    expect(compareClusterVersions('v1.34.1-ame.0', 'v1.34.1')).toBe(-1);
  });

  it('accepts a missing leading v', () => {
    expect(compareClusterVersions('1.34.1', 'v1.34.1')).toBe(0);
  });

  it('gives no answer for something that is not a version', () => {
    expect(compareClusterVersions('', 'v1.34.1')).toBeNull();
    expect(compareClusterVersions('stable', 'v1.34.1')).toBeNull();
    expect(compareClusterVersions('v1.34', 'v1.34.1')).toBeNull();
  });
});

describe('describePlayhouseUpgrade', () => {
  const listed = ['v1.34.1', 'v1.35.0'];

  it('reports an upgrade when the available channel is ahead and acloud lists its version', () => {
    expect(describePlayhouseUpgrade(cluster('v1.34.1', 'v1.35.0'), listed)).toEqual({
      state: 'available',
      version: 'v1.35.0',
      installsAutomatically: false,
    });
  });

  it('says when the upgrade installs automatically', () => {
    expect(
      describePlayhouseUpgrade(cluster('v1.34.1', 'v1.35.0', { autoUpgrade: true }), listed),
    ).toMatchObject({ state: 'available', installsAutomatically: true });
  });

  it('is up to date when the channel points at the running version', () => {
    expect(describePlayhouseUpgrade(cluster('v1.34.1', 'v1.34.1'), listed)).toEqual({
      state: 'up-to-date',
    });
    expect(describePlayhouseUpgrade(cluster('v1.34.1', 'v1.34.1'), null)).toEqual({
      state: 'up-to-date',
    });
  });

  it('stays unknown when the channel is behind the running version', () => {
    expect(describePlayhouseUpgrade(cluster('v1.35.0', 'v1.34.1'), listed).state).toBe('unknown');
  });

  it('stays unknown when the channel is not available or not reported', () => {
    expect(
      describePlayhouseUpgrade(cluster('v1.34.1', 'v1.35.0', { available: false }), listed).state,
    ).toBe('unknown');
    expect(
      describePlayhouseUpgrade(cluster('v1.34.1', 'v1.35.0', { available: null }), listed).state,
    ).toBe('unknown');
  });

  it('stays unknown when acloud could not list or does not list the channel version', () => {
    expect(describePlayhouseUpgrade(cluster('v1.34.1', 'v1.35.0'), null).state).toBe('unknown');
    expect(describePlayhouseUpgrade(cluster('v1.34.1', 'v1.36.0'), listed).state).toBe('unknown');
  });

  it('stays unknown without cluster details, a channel or readable versions', () => {
    expect(describePlayhouseUpgrade(null, listed).state).toBe('unknown');
    expect(describePlayhouseUpgrade(cluster('v1.34.1', '', { channel: false }), listed).state).toBe(
      'unknown',
    );
    expect(describePlayhouseUpgrade(cluster('v1.34.1', ''), listed).state).toBe('unknown');
    expect(describePlayhouseUpgrade(cluster('', 'v1.35.0'), listed).state).toBe('unknown');
    expect(describePlayhouseUpgrade(cluster('v1.34.1', 'edge'), listed).state).toBe('unknown');
  });
});
