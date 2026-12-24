import { Playroom, PlayroomSort } from '../models/playroom';

/** Newest first; rooms with an unknown age come last. */
function compareAge(left: number | null, right: number | null): number {
  if (left === null || right === null) return Number(left === null) - Number(right === null);
  return left - right;
}

export function sortPlayrooms(
  rooms: readonly Playroom[],
  sort: PlayroomSort,
  isPinned: (room: Playroom) => boolean,
): Playroom[] {
  return [...rooms].sort((left, right) => {
    const pinned = Number(isPinned(right)) - Number(isPinned(left));
    return (
      pinned ||
      (sort === 'age'
        ? compareAge(left.ageMin, right.ageMin) || left.name.localeCompare(right.name)
        : sort === 'status'
          ? left.status.localeCompare(right.status) || left.name.localeCompare(right.name)
          : left.name.localeCompare(right.name))
    );
  });
}

/**
 * Yours first, everyone else's below. Without a known current user nothing is
 * yours and nothing is anyone else's: `ownership` stays unknown.
 */
export type PlayroomOwnership =
  { known: false; rooms: Playroom[] } | { known: true; yours: Playroom[]; colleagues: Playroom[] };

/** Keeps the order it is given, so pinned rooms and the chosen sort carry into both lists. */
export function splitPlayroomsByOwnership(
  rooms: readonly Playroom[],
  currentUser: string,
): PlayroomOwnership {
  if (!currentUser) return { known: false, rooms: [...rooms] };
  return {
    known: true,
    yours: rooms.filter((room) => room.owner === currentUser),
    colleagues: rooms.filter((room) => room.owner !== currentUser),
  };
}
