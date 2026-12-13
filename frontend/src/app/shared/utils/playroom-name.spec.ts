import { NAME_RE } from './forms';
import {
  RANDOM_NAME_ADJECTIVES,
  RANDOM_NAME_NOUNS,
  firstFreePlayroomName,
  pickRandomPlayroomName,
  suggestPlayroomName,
  suggestPlayroomNameFromRepository,
} from './playroom-name';

describe('suggestPlayroomName', () => {
  it.each([
    ['My_API Room', 'my-api-room'],
    ['--Hello!@ World_--', 'hello-world'],
    ['api-v2', 'api-v2'],
    ['', ''],
    ['!@#$%', ''],
    ['  ___  ', ''],
    ['UPPER  CASE', 'upper-case'],
    ['Café room', 'caf-room'],
  ])('cleans %s to %s', (text, expected) => {
    expect(suggestPlayroomName(text)).toBe(expected);
  });
});

describe('suggestPlayroomNameFromRepository', () => {
  it.each([
    ['https://gitlab.example.com/team/api-service.git', 'api-service'],
    ['https://gitlab.example.com/team/api-service', 'api-service'],
    ['https://gitlab.example.com/team/api-service.git@feature/login', 'api-service'],
    ['https://github.com/avisi-cloud/Acloud_Playrooms.git', 'acloud-playrooms'],
    ['  https://github.com/org/repo/  ', 'repo'],
  ])('names %s %s', (entry, expected) => {
    expect(suggestPlayroomNameFromRepository(entry)).toBe(expected);
  });

  it('keeps at most 50 characters and no trailing dash', () => {
    const name = suggestPlayroomNameFromRepository(`https://example.com/org/${'a'.repeat(49)}-bbb`);
    expect(name).toBe('a'.repeat(49));
    expect(
      NAME_RE.test(suggestPlayroomNameFromRepository(`https://example.com/org/${'c'.repeat(80)}`)),
    ).toBe(true);
  });

  it.each([
    '',
    '   ',
    'git@gitlab.example.com:team/api.git',
    'http://gitlab.example.com/team/api.git',
    'https://user:token@gitlab.example.com/team/api.git',
    'https://gitlab.example.com/',
    'https://example.com/org/%%%',
  ])('gives an empty name for %j', (entry) => {
    expect(suggestPlayroomNameFromRepository(entry)).toBe('');
  });
});

describe('pickRandomPlayroomName', () => {
  it('has two fixed lists of at least 30 DNS-safe words', () => {
    for (const words of [RANDOM_NAME_ADJECTIVES, RANDOM_NAME_NOUNS]) {
      expect(words.length).toBeGreaterThanOrEqual(30);
      expect(new Set(words).size).toBe(words.length);
      for (const word of words) expect(word, word).toMatch(/^[a-z]+$/);
    }
  });

  it('joins an adjective and a noun chosen by the random source', () => {
    expect(pickRandomPlayroomName(() => 0)).toBe(
      `${RANDOM_NAME_ADJECTIVES[0]}-${RANDOM_NAME_NOUNS[0]}`,
    );
    expect(pickRandomPlayroomName(() => 0.999999)).toBe(
      `${RANDOM_NAME_ADJECTIVES.at(-1)}-${RANDOM_NAME_NOUNS.at(-1)}`,
    );
    expect(pickRandomPlayroomName(() => 1)).toBe(
      `${RANDOM_NAME_ADJECTIVES.at(-1)}-${RANDOM_NAME_NOUNS.at(-1)}`,
    );
  });

  it('always gives a valid name, even for the longest word pair', () => {
    const longest = (words: readonly string[]) =>
      words.reduce((a, b) => (b.length > a.length ? b : a));
    expect(NAME_RE.test(`${longest(RANDOM_NAME_ADJECTIVES)}-${longest(RANDOM_NAME_NOUNS)}`)).toBe(
      true,
    );
    for (let step = 0; step < 100; step++) {
      expect(NAME_RE.test(pickRandomPlayroomName(() => step / 100))).toBe(true);
    }
  });

  it('uses Math.random when given no source', () => {
    expect(NAME_RE.test(pickRandomPlayroomName())).toBe(true);
  });
});

describe('firstFreePlayroomName', () => {
  it('keeps the base while it is free', () => {
    expect(firstFreePlayroomName('api', [])).toBe('api');
    expect(firstFreePlayroomName('api', ['web', 'api-2'])).toBe('api');
  });

  it('counts up from 2 past the taken names', () => {
    expect(firstFreePlayroomName('api', ['api'])).toBe('api-2');
    expect(firstFreePlayroomName('api', ['api', 'api-2'])).toBe('api-3');
    expect(firstFreePlayroomName('api', ['api', 'api-2', 'api-4'])).toBe('api-3');
  });

  it('keeps a 50 character base inside the limit', () => {
    const base = 'a'.repeat(50);
    const name = firstFreePlayroomName(base, [base]);
    expect(name).toBe(`${'a'.repeat(48)}-2`);
    expect(NAME_RE.test(name)).toBe(true);
  });
});
