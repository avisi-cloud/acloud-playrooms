import { listingToRoom } from './playroom-mappers';
import { sortPlayrooms, splitPlayroomsByOwnership } from './playroom-overview';

const room = (name: string, owner = '', ageMin: number | null = 0, status = 'Ready') => ({
  ...listingToRoom({ Name: name, Owner: owner, Status: status }, 'playhouse-platform-dev'),
  ageMin,
});

describe('sortPlayrooms', () => {
  const rooms = [room('zeta', '', 2, 'Stopped'), room('alpha', '', 1), room('beta', '', 1)];
  const isPinned = (candidate: { name: string }) => candidate.name === 'zeta';

  for (const sort of ['name', 'age', 'status'] as const) {
    it(`puts pins first, sorts by ${sort} and breaks ties by name without mutating input`, () => {
      const sorted = sortPlayrooms(rooms, sort, isPinned);
      expect(sorted.map((candidate) => candidate.name)).toEqual(['zeta', 'alpha', 'beta']);
      expect(sorted).not.toBe(rooms);
      expect(rooms.map((candidate) => candidate.name)).toEqual(['zeta', 'alpha', 'beta']);
    });
  }

  it('puts rooms with an unknown age last when sorting by age', () => {
    const rooms = [room('alpha', '', null), room('zeta', '', 4), room('beta', '', null)];
    expect(sortPlayrooms(rooms, 'age', () => false).map((candidate) => candidate.name)).toEqual([
      'zeta',
      'alpha',
      'beta',
    ]);
  });

  it('sorts ages ascending and statuses alphabetically within pinned and unpinned rooms', () => {
    const rooms = [
      room('alpha', '', 5, 'Stopped'),
      room('zeta', '', 1),
      room('beta', '', 3, 'Failed'),
    ];
    expect(sortPlayrooms(rooms, 'age', () => false).map((candidate) => candidate.name)).toEqual([
      'zeta',
      'beta',
      'alpha',
    ]);
    expect(sortPlayrooms(rooms, 'status', () => false).map((candidate) => candidate.name)).toEqual([
      'beta',
      'zeta',
      'alpha',
    ]);
  });
});

describe('splitPlayroomsByOwnership', () => {
  it('puts your rooms first and everyone else’s, including unreported owners, among colleagues', () => {
    const rooms = [
      room('unknown'),
      room('other', 'z@example.test'),
      room('mine', 'me@example.test'),
      room('first', 'a@example.test'),
    ];
    const split = splitPlayroomsByOwnership(rooms, 'me@example.test');
    expect(split).toMatchObject({ known: true });
    if (!split.known) return;
    expect(split.yours.map((candidate) => candidate.name)).toEqual(['mine']);
    expect(split.colleagues.map((candidate) => candidate.name)).toEqual([
      'unknown',
      'other',
      'first',
    ]);
    expect(rooms[0].name).toBe('unknown');
  });

  it('keeps the given order in both lists, so pins and the chosen sort carry over', () => {
    const rooms = [
      room('alpha', 'dev@b.test'),
      room('zeta', 'me@example.test'),
      room('beta', 'dev@a.test'),
      room('gamma', 'me@example.test'),
    ];
    const sorted = sortPlayrooms(rooms, 'name', (candidate) => candidate.name === 'zeta');
    const split = splitPlayroomsByOwnership(sorted, 'me@example.test');
    if (!split.known) throw new Error('expected a known user');
    expect(split.yours.map((candidate) => candidate.name)).toEqual(['zeta', 'gamma']);
    expect(split.colleagues.map((candidate) => candidate.name)).toEqual(['alpha', 'beta']);
  });

  it('says nothing about ownership while the current user is unknown', () => {
    const rooms = [room('a', 'me@example.test'), room('b', 'other@example.test'), room('c')];
    expect(splitPlayroomsByOwnership(rooms, '')).toEqual({ known: false, rooms });
  });

  it('returns empty lists, not a missing split, when a known user has no rooms', () => {
    expect(splitPlayroomsByOwnership([], 'me@example.test')).toEqual({
      known: true,
      yours: [],
      colleagues: [],
    });
  });
});
