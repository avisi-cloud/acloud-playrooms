import type { Playroom, StatusKey } from '../models/playroom';

type PlayroomPoolLabel = 'playroom' | 'playroom-privileged';

/** The node pool facts that can be known; null is "not reported". */
export interface PoolCapacityFacts {
  labels: Readonly<Partial<Record<PlayroomPoolLabel, string>>> | null;
  autoScaling: boolean | null;
  minSize: number | null;
  maxSize: number | null;
}

export type CapacityHintSeverity = 'info' | 'warn';

export interface CapacityHint {
  severity: CapacityHintSeverity;
  text: string;
}

const STATUSES_WAITING_FOR_A_NODE: readonly StatusKey[] = ['creating', 'starting'];
const STATUSES_NOT_ON_A_NODE: readonly StatusKey[] = ['stopped', 'failed', 'deleting'];

function roomsWaiting(rooms: readonly Playroom[]): number {
  return rooms.filter((room) => STATUSES_WAITING_FOR_A_NODE.includes(room.status)).length;
}

function someRoomIsOnANode(rooms: readonly Playroom[]): boolean {
  return rooms.some((room) => !STATUSES_NOT_ON_A_NODE.includes(room.status));
}

function findPlayroomPool(
  pools: readonly PoolCapacityFacts[],
  label: PlayroomPoolLabel,
): PoolCapacityFacts | undefined {
  const matchingPools = pools.filter((pool) => pool.labels?.[label] === 'true');
  return matchingPools.length === 1 ? matchingPools[0] : undefined;
}

export function waitingPlayroomPoolLabel(room: Playroom): PlayroomPoolLabel | null {
  const waiting =
    (room.status === 'starting' && !room.host) ||
    (room.status === 'creating' && room.rawStatus === 'Pending');
  if (!waiting) return null;

  switch (room.capabilityProfile) {
    case 'privileged':
      return 'playroom-privileged';
    case 'default':
    case 'minimal':
    case 'standard':
      return 'playroom';
    default:
      return null;
  }
}

export function describePlayroomNodeStart(
  pools: readonly PoolCapacityFacts[] | null,
  room: Playroom,
): string | null {
  const label = waitingPlayroomPoolLabel(room);
  if (!label || !pools) return null;
  const pool = findPlayroomPool(pools, label);
  if (
    !pool ||
    pool.minSize !== 0 ||
    !pool.autoScaling ||
    pool.maxSize === null ||
    pool.maxSize <= 0
  )
    return null;

  // The CLI reports pool settings but does not report whether a node is ready.
  return 'Starting a node can take a few minutes.';
}

/**
 * Acloud reports no CPU or memory per node and no current node count, so only
 * what the pool settings and the room list prove is said; anything else is no hint.
 * `rooms` must be the whole room list of the playhouse, or null when it is not loaded.
 */
export function describePlayroomCapacity(
  pools: readonly PoolCapacityFacts[] | null,
  rooms: readonly Playroom[] | null,
  privileged: boolean,
): CapacityHint | null {
  if (!pools || !rooms) return null;
  const pool = findPlayroomPool(pools, privileged ? 'playroom-privileged' : 'playroom');
  if (!pool || pool.autoScaling === null || pool.minSize === null || pool.maxSize === null)
    return null;

  if (pool.maxSize === 0) {
    return {
      severity: 'warn',
      text: "Probably won't fit: the pool for new playrooms has no nodes.",
    };
  }
  const poolCanGrow = pool.autoScaling && pool.maxSize > pool.minSize;
  const waiting = roomsWaiting(rooms);
  if (!poolCanGrow && waiting > 0) {
    return {
      severity: 'warn',
      text: `Probably won't fit: the pool cannot add nodes and ${waiting} ${waiting === 1 ? 'room is' : 'rooms are'} already waiting.`,
    };
  }
  if (pool.autoScaling && pool.minSize === 0 && !someRoomIsOnANode(rooms)) {
    return {
      severity: 'info',
      text: 'Needs a new node: the pool is empty, so starting takes a few minutes.',
    };
  }
  return null;
}
