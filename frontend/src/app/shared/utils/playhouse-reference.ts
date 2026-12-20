import type { PlayhouseEntry } from '../models/playhouse';

type PlayhouseNames = Pick<PlayhouseEntry, 'Slug' | 'Environment'>;

/** `<environment>/<slug>` only when another listed playhouse has the same slug, so acloud can tell them apart. */
export function playhouseReference(
  playhouse: PlayhouseNames,
  listed: readonly PlayhouseNames[],
): string {
  const sameSlug = listed.filter((entry) => entry.Slug === playhouse.Slug);
  if (sameSlug.length > 1 && playhouse.Environment) {
    return `${playhouse.Environment}/${playhouse.Slug}`;
  }
  return playhouse.Slug;
}

export function isChosenPlayhouse(
  playhouse: PlayhouseNames,
  chosen: string,
  listed: readonly PlayhouseNames[],
): boolean {
  return chosen !== '' && playhouseReference(playhouse, listed) === chosen;
}

/** The environment and cloud account the list reported, joined for one line; empty when neither is known. */
export function describePlayhouseScope(playhouse: PlayhouseEntry): string {
  return [playhouse.Environment, playhouse.CloudAccount].filter(Boolean).join(' · ');
}

/** The listed playhouse a stored reference names: `<environment>/<slug>` or a bare slug. */
export function findPlayhouse<T extends PlayhouseNames>(
  reference: string,
  listed: readonly T[],
): T | undefined {
  return (
    listed.find((entry) => isChosenPlayhouse(entry, reference, listed)) ??
    listed.find((entry) => entry.Slug === reference)
  );
}
