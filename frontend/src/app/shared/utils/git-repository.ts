/** One `--git` entry split into its parts, the way acloud splits it. */
export interface GitRepository {
  url: string;
  /** Branch, tag or commit; empty clones the default branch. */
  ref: string;
  /** The folder under ~/workspace acloud clones into. */
  directory: string;
}

/** The forwarded tokens acloud tries for every clone, in its own order; the first one forwarded wins. */
export const GIT_CLONE_TOKENS = ['GITLAB_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN'] as const;
export type GitCloneToken = (typeof GIT_CLONE_TOKENS)[number];

export const RECENT_GIT_REPOSITORY_LIMIT = 10;

/** Only standard SSH remotes have a predictable HTTPS equivalent. */
export function httpsFromSshRemote(entry: string): string | undefined {
  const raw = entry.trim();
  const match = /^(?:git@([a-z0-9.-]+):|ssh:\/\/git@([a-z0-9.-]+)(?::22)?\/)(.+)$/i.exec(raw);
  if (!match) return undefined;
  const host = match[1] ?? match[2];
  const pathWithRef = match[3];
  const refStart = pathWithRef.lastIndexOf('@');
  const path = refStart < 0 ? pathWithRef : pathWithRef.slice(0, refStart);
  const ref = refStart < 0 ? '' : pathWithRef.slice(refStart);
  if (
    !host.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)) ||
    /[\s@?#:\\]/.test(path) ||
    path.split('/').some((part) => !part || part === '.' || part === '..') ||
    (ref && (ref === '@' || /\s/.test(ref)))
  ) {
    return undefined;
  }
  const https = `https://${host}/${path}${ref}`;
  return gitRepositoryProblem(https) ? undefined : https;
}

/** Matches acloud's URL[@REF] parsing: the last '@' after '://' starts the ref, because acloud forbids credentials in the URL. */
export function parseGitRepository(entry: string): GitRepository {
  const raw = entry.trim();
  const schemeEnd = raw.indexOf('://');
  const refStart = raw.lastIndexOf('@');
  const hasRef = schemeEnd > 0 && refStart > schemeEnd;
  const url = hasRef ? raw.slice(0, refStart) : raw;
  return {
    url,
    ref: hasRef ? raw.slice(refStart + 1) : '',
    directory: directoryOfRepositoryUrl(url),
  };
}

/** The entry with another ref; an empty ref writes the plain URL, which clones the default branch. */
export function gitRepositoryWithRef(entry: string, ref: string): string {
  const { url } = parseGitRepository(entry);
  return ref ? `${url}@${ref}` : url;
}

/** Why acloud would not clone this entry, in one line; empty when it would (or the row is blank). */
export function gitRepositoryProblem(entry: string): string {
  const raw = entry.trim();
  if (!raw) return '';
  const schemeEnd = raw.indexOf('://');
  const scheme = schemeEnd > 0 ? raw.slice(0, schemeEnd).toLowerCase() : '';
  if (scheme === 'ssh' || (!scheme && raw.includes('@'))) {
    return 'acloud skips SSH remotes. Use the HTTPS URL, or clone it after connecting.';
  }
  if (scheme !== 'https') return 'Use an https:// URL.';
  if (hasCredentialsInUrl(raw)) {
    return 'Remove the user name from the URL and forward a token under Environment variables.';
  }
  if (!gitRepositoryHostAndPath(raw)) {
    return 'Add the repository path, such as https://host/group/repo.git.';
  }
  return '';
}

/** A hint, never a block: a public repository clones without a token, and only the host says which token a private one needs. */
export function gitTokenHint(entry: string, environmentVariables: string[]): string {
  if (gitRepositoryProblem(entry)) return '';
  const address = gitRepositoryHostAndPath(entry);
  if (!address) return '';
  const neededTokens = tokensAcceptedByHost(address.host);
  if (!neededTokens.length) return '';
  const cloneToken = tokenAcloudClonesWith(environmentVariables);
  if (cloneToken && neededTokens.includes(cloneToken)) return '';
  if (cloneToken) {
    return `If this repository is private: acloud clones with ${cloneToken}, not ${neededTokens[0]}.`;
  }
  return `If this repository is private, forward ${neededTokens[0]} under Environment variables.`;
}

/** The first forwarded clone token, as acloud picks it; KEY and KEY=VALUE both forward KEY. */
export function tokenAcloudClonesWith(environmentVariables: string[]): GitCloneToken | undefined {
  const forwardedKeys = environmentVariables.map((entry) => entry.split('=')[0].trim());
  return GIT_CLONE_TOKENS.find((token) => forwardedKeys.includes(token));
}

/** The URL without its ref and without any user name or password, for remembering. */
export function gitRepositoryUrlWithoutCredentials(entry: string): string {
  return parseGitRepository(
    entry.trim().replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/]*@(?=[^/]*\/)/i, '$1'),
  ).url;
}

/** Reads the repository's display path without credentials, a clone suffix or a ref. */
export function gitRepositoryHostAndPath(
  entry: string,
): { host: string; path: string } | undefined {
  const remote = entry.trim().replace(/^git@([a-z0-9.-]+):/i, 'ssh://git@$1/');
  try {
    const { host, pathname } = new URL(gitRepositoryUrlWithoutCredentials(remote));
    const path = pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
    return host && path && !path.endsWith('/') ? { host, path } : undefined;
  } catch {
    return undefined;
  }
}

/** Search results use clone URLs, while pasted browser URLs can omit the .git suffix. */
export function gitRepositorySelectionKey(entry: string): string {
  const url = gitRepositoryUrlWithoutCredentials(entry);
  try {
    const address = new URL(url);
    address.pathname = address.pathname.replace(/\/+$/, '').replace(/\.git$/, '');
    return address.href;
  } catch {
    return url;
  }
}

/** Newest first, without duplicates, at most ten; entries acloud would not clone are left out. */
export function rememberRecentGitRepositories(recent: string[], used: string[]): string[] {
  const usedUrls = used
    .map(gitRepositoryUrlWithoutCredentials)
    .filter((url) => url && !gitRepositoryProblem(url));
  return [...new Set([...usedUrls, ...recent])].slice(0, RECENT_GIT_REPOSITORY_LIMIT);
}

export function tokensAcceptedByHost(host: string): GitCloneToken[] {
  const lowerHost = host.toLowerCase();
  if (lowerHost === 'github.com') return ['GITHUB_TOKEN', 'GH_TOKEN'];
  if (lowerHost.includes('gitlab')) return ['GITLAB_TOKEN'];
  return [];
}

function hasCredentialsInUrl(raw: string): boolean {
  const afterScheme = raw.slice(raw.indexOf('://') + 3);
  const pathStart = afterScheme.indexOf('/');
  return pathStart >= 0 && afterScheme.slice(0, pathStart).includes('@');
}

// acloud's clone folder: the last path segment, without trailing slashes or ".git".
function directoryOfRepositoryUrl(url: string): string {
  const trimmed = url.replace(/\/+$/, '');
  return trimmed.slice(trimmed.lastIndexOf('/') + 1).replace(/\.git$/, '');
}
