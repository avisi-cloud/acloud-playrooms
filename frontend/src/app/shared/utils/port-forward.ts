const HIGHEST_PORT = 65535;

function isPortNumber(text: string): boolean {
  return /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= HIGHEST_PORT;
}

/** What is wrong with one forwarded port, "3000" or "8080:80"; undefined when it is fine. */
export function portProblemOf(entry: string): string | undefined {
  const parts = entry.split(':');
  if (parts.length > 2) return `${entry} has too many colons. Write 3000 or 8080:3000.`;
  const invalid = parts.find((part) => !isPortNumber(part));
  if (invalid === undefined) return undefined;
  const number = invalid.trim();
  return /^\d+$/.test(number)
    ? `${number} isn't a port. Ports go from 1 to ${HIGHEST_PORT}.`
    : `${entry} isn't a port. Write 3000 or 8080:3000.`;
}

/** A port written with the wrong separator, such as "8080-80" or "8080 80", is one click from right. */
export function portFixOf(entry: string): { label: string; entry: string } | undefined {
  const match = /^(\d+)[\s\-;/,.]+(\d+)$/.exec(entry);
  if (!match) return undefined;
  const fixed = `${match[1]}:${match[2]}`;
  return portProblemOf(fixed) ? undefined : { label: `Use ${fixed}`, entry: fixed };
}
