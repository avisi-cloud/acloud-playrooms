import { NAME_RE } from './forms';
import { gitRepositoryProblem, parseGitRepository } from './git-repository';

export function suggestPlayroomName(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '');
}

const PLAYROOM_NAME_MAX_LENGTH = 50;

/** The clone folder of a repository as a name; empty when the entry is blank, would not clone, or has no usable folder. */
export function suggestPlayroomNameFromRepository(entry: string): string {
  if (!entry.trim() || gitRepositoryProblem(entry)) return '';
  const name = suggestPlayroomName(parseGitRepository(entry).directory)
    .slice(0, PLAYROOM_NAME_MAX_LENGTH)
    .replace(/-+$/, '');
  return NAME_RE.test(name) ? name : '';
}

export const RANDOM_NAME_ADJECTIVES = [
  'amber',
  'bold',
  'brave',
  'bright',
  'calm',
  'clever',
  'cosmic',
  'cozy',
  'crisp',
  'eager',
  'fancy',
  'gentle',
  'golden',
  'happy',
  'jolly',
  'keen',
  'lively',
  'lucky',
  'merry',
  'mighty',
  'nimble',
  'noble',
  'plucky',
  'proud',
  'quick',
  'quiet',
  'rapid',
  'shiny',
  'silent',
  'sunny',
  'swift',
  'witty',
] as const;

export const RANDOM_NAME_NOUNS = [
  'badger',
  'beacon',
  'bridge',
  'canyon',
  'comet',
  'falcon',
  'forest',
  'garden',
  'harbor',
  'island',
  'lantern',
  'meadow',
  'mountain',
  'orchid',
  'otter',
  'panda',
  'pebble',
  'pine',
  'planet',
  'rabbit',
  'river',
  'rocket',
  'sparrow',
  'summit',
  'tiger',
  'trail',
  'tulip',
  'valley',
  'willow',
  'workshop',
  'yonder',
  'zebra',
] as const;

function pickWord(words: readonly string[], random: () => number): string {
  return words[Math.min(words.length - 1, Math.floor(random() * words.length))];
}

/** `adjective-noun` from two fixed lists; the random source is a parameter so a test can choose the words. */
export function pickRandomPlayroomName(random: () => number = Math.random): string {
  return `${pickWord(RANDOM_NAME_ADJECTIVES, random)}-${pickWord(RANDOM_NAME_NOUNS, random)}`;
}

/** The base when it is free, else `base-2`, `base-3` and so on; the number stays inside the name length limit. */
export function firstFreePlayroomName(base: string, takenNames: readonly string[]): string {
  if (!takenNames.includes(base)) return base;
  for (let number = 2; ; number++) {
    const suffix = `-${number}`;
    const candidate =
      base.slice(0, PLAYROOM_NAME_MAX_LENGTH - suffix.length).replace(/-+$/, '') + suffix;
    if (!takenNames.includes(candidate)) return candidate;
  }
}
