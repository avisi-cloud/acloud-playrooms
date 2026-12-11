const SHORT_DIGEST_LENGTH = 12;

/** Name and tag tell rooms apart; the registry path in front is what the ellipsis should lose. */
export function shortImageName(image: string): string {
  const [reference, digest] = image.split('@', 2);
  const name = reference.slice(reference.lastIndexOf('/') + 1);
  if (!digest || name.includes(':')) return name;
  return `${name}@${digest.slice(0, digest.indexOf(':') + 1 + SHORT_DIGEST_LENGTH)}`;
}
