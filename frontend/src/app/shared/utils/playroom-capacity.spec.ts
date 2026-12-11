import { Playroom } from '../models/playroom';
import { listingToRoom } from './playroom-mappers';
import {
  PoolCapacityFacts,
  describePlayroomCapacity,
  describePlayroomNodeStart,
} from './playroom-capacity';

function room(status: string, capabilityProfile = 'minimal'): Playroom {
  return listingToRoom({ Name: 'r', Status: status, CapabilityProfile: capabilityProfile }, 'p');
}

function pool(overrides: Partial<PoolCapacityFacts> = {}): PoolCapacityFacts {
  return { labels: { playroom: 'true' }, autoScaling: true, minSize: 0, maxSize: 4, ...overrides };
}

describe('describePlayroomCapacity', () => {
  it('says nothing when pools or rooms are not known', () => {
    expect(describePlayroomCapacity(null, [], false)).toBeNull();
    expect(describePlayroomCapacity([pool()], null, false)).toBeNull();
  });

  it('says nothing when the pool is missing or its settings are not reported', () => {
    expect(describePlayroomCapacity([pool({ labels: {} })], [], false)).toBeNull();
    expect(describePlayroomCapacity([pool({ autoScaling: null })], [], false)).toBeNull();
    expect(describePlayroomCapacity([pool({ minSize: null })], [], false)).toBeNull();
    expect(describePlayroomCapacity([pool({ maxSize: null })], [], false)).toBeNull();
  });

  it('warns when the pool can never have a node', () => {
    expect(
      describePlayroomCapacity([pool({ autoScaling: false, minSize: 0, maxSize: 0 })], [], false),
    ).toEqual({
      severity: 'warn',
      text: "Probably won't fit: the pool for new playrooms has no nodes.",
    });
  });

  it('warns when a pool that cannot grow already has rooms waiting', () => {
    const fixed = pool({ autoScaling: false, minSize: 2, maxSize: 2 });
    expect(describePlayroomCapacity([fixed], [room('Ready'), room('Pending')], false)).toEqual({
      severity: 'warn',
      text: "Probably won't fit: the pool cannot add nodes and 1 room is already waiting.",
    });
    const stuck = pool({ autoScaling: true, minSize: 3, maxSize: 3 });
    expect(
      describePlayroomCapacity([stuck], [room('Pending'), room('Init')], false)?.text,
    ).toContain('2 rooms are already waiting');
  });

  it('says nothing for a pool that cannot grow while no room is waiting', () => {
    const fixed = pool({ autoScaling: false, minSize: 2, maxSize: 2 });
    expect(describePlayroomCapacity([fixed], [room('Ready')], false)).toBeNull();
  });

  it('says a new node is needed when the pool scales from zero and no room is on a node', () => {
    const hint = describePlayroomCapacity([pool()], [room('Stopped'), room('Failed')], false);
    expect(hint).toEqual({
      severity: 'info',
      text: 'Needs a new node: the pool is empty, so starting takes a few minutes.',
    });
    expect(describePlayroomCapacity([pool()], [], false)?.severity).toBe('info');
  });

  it('says nothing when a room already holds a node, or the pool keeps a node', () => {
    expect(describePlayroomCapacity([pool()], [room('Ready')], false)).toBeNull();
    expect(describePlayroomCapacity([pool()], [room('Pending')], false)).toBeNull();
    expect(describePlayroomCapacity([pool({ minSize: 1 })], [], false)).toBeNull();
  });

  it('reads the privileged pool for a privileged room', () => {
    const pools = [
      pool(),
      pool({ labels: { 'playroom-privileged': 'true' }, autoScaling: false, maxSize: 0 }),
    ];
    expect(describePlayroomCapacity(pools, [], false)?.severity).toBe('info');
    expect(describePlayroomCapacity(pools, [], true)?.severity).toBe('warn');
  });
});

describe('describePlayroomNodeStart', () => {
  const pending = room('Pending');
  const hint = 'Starting a node can take a few minutes.';

  it('explains a possible scale-up while starting or pending', () => {
    expect(describePlayroomNodeStart([pool()], pending)).toBe(hint);
    expect(describePlayroomNodeStart([pool()], { ...room('Stopped'), status: 'starting' })).toBe(
      hint,
    );
  });

  it.each(['ContainerCreating', 'PodInitializing', 'Ready', 'Stopped', 'ImagePullBackOff'])(
    'omits the hint when the reported status is %s',
    (status) => {
      expect(describePlayroomNodeStart([pool()], room(status))).toBeNull();
    },
  );

  it('omits the hint when a pool cannot scale from zero or its settings are unknown', () => {
    expect(describePlayroomNodeStart(null, pending)).toBeNull();
    for (const settings of [
      { minSize: 1 },
      { minSize: null },
      { maxSize: 0 },
      { maxSize: null },
      { autoScaling: false },
      { autoScaling: null },
    ]) {
      expect(describePlayroomNodeStart([pool(settings)], pending)).toBeNull();
    }
  });

  it('uses the dedicated pool labels and requires a reported capability profile', () => {
    const privileged = room('Pending', 'privileged');
    const privilegedPool = pool({ labels: { 'playroom-privileged': 'true' } });
    expect(describePlayroomNodeStart([pool(), privilegedPool], privileged)).toBe(hint);
    expect(describePlayroomNodeStart([pool()], privileged)).toBeNull();
    expect(describePlayroomNodeStart([privilegedPool, privilegedPool], privileged)).toBeNull();
    expect(describePlayroomNodeStart([privilegedPool], pending)).toBeNull();
    const unlabeledPlayroomPool = { ...pool({ labels: null }), name: 'playrooms' };
    expect(describePlayroomNodeStart([unlabeledPlayroomPool], pending)).toBeNull();
    expect(describePlayroomNodeStart([pool()], room('Pending', ''))).toBeNull();
  });
});
