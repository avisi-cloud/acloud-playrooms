import type {
  CreateForm,
  HttpProxyCAAction,
  HttpProxyCAMode,
  UpdateForm,
} from '../models/playroom';
import type { PlayhouseEntry } from '../models/playhouse';
import {
  HTTP_PROXY_NEEDS_LAYOUT_UPDATE_HINT,
  playhouseSupportsHttpProxy,
} from './playhouse-layout';

export const HTTP_PROXY_MAX_FILE_BYTES = 1024 * 1024;
export const HTTP_PROXY_PRIVILEGED_WARNING =
  'This playroom is privileged: an agent that escapes to the node can bypass the HTTP proxy.';

export function httpProxyLayoutProblem(playhouse: PlayhouseEntry | undefined): string {
  const support = playhouse ? playhouseSupportsHttpProxy(playhouse) : null;
  if (support === false) return HTTP_PROXY_NEEDS_LAYOUT_UPDATE_HINT;
  return support === null ? 'HTTP proxy support is not reported for this playhouse.' : '';
}

export function createHttpProxyEnabled(form: CreateForm): boolean {
  return !!(form.httpProxyEnabled || form.httpProxyImage.trim());
}

export function createHttpProxyCAMode(form: CreateForm): HttpProxyCAMode {
  return (
    form.httpProxyCAMode ??
    (form.httpProxyGenerateCADir ? 'generate' : form.httpProxyCAFile ? 'certificate' : 'none')
  );
}

export function splitHttpProxyFile(entry: string): { local: string; destination: string } {
  const colon = entry.lastIndexOf(':');
  if (colon < 0) return { local: entry, destination: '' };
  return { local: entry.slice(0, colon), destination: entry.slice(colon + 1) };
}

function isAbsoluteProxyPath(path: string): boolean {
  return (
    path.startsWith('/') &&
    path
      .slice(1)
      .split('/')
      .every((part) => part && part !== '.' && part !== '..' && !part.includes(':'))
  );
}

export function httpProxyFilesProblem(entries: string[]): string {
  const destinations = new Set<string>();
  for (const entry of entries.filter((entry) => entry.trim())) {
    const { local, destination } = splitHttpProxyFile(entry.trim());
    if (!local || !isAbsoluteProxyPath(destination))
      return 'Give each proxy file an absolute path in the proxy.';
    if (destinations.has(destination)) return 'Give each proxy file a different path in the proxy.';
    destinations.add(destination);
  }
  return '';
}

export function httpProxyEnvironmentProblem(entries: string[], updating = false): string {
  for (const entry of entries.map((entry) => entry.trim()).filter(Boolean)) {
    const valid = entry.includes('=')
      ? /^[-._A-Za-z][-._A-Za-z0-9]*$/.test(entry.split('=')[0])
      : /^[A-Za-z_][A-Za-z0-9_]*$/.test(entry);
    if (!valid) return 'Enter a variable name or NAME=value for each proxy environment variable.';
    if (updating && entry.toLowerCase() === 'none')
      return 'Use Remove all to clear proxy environment variables.';
  }
  return '';
}

export function httpProxyCAProblem(
  mode: HttpProxyCAAction,
  directory: string,
  file: string,
): string {
  if (mode === 'generate' && !isAbsoluteProxyPath(directory.trim()))
    return 'Enter an absolute directory for the generated CA.';
  if (mode === 'certificate' && !file.trim())
    return 'Choose a PEM file for the proxy CA certificate.';
  return '';
}

export function changesHttpProxyCA(form: UpdateForm): boolean {
  return form.httpProxyCAMode !== 'keep' && form.httpProxyCAMode !== 'none';
}

export function changesHttpProxy(form: UpdateForm): boolean {
  return (
    form.httpProxyImageAction !== 'keep' ||
    form.httpProxyEnvAction !== 'keep' ||
    form.httpProxyFilesAction !== 'keep' ||
    changesHttpProxyCA(form)
  );
}

export function httpProxyRequiresNamespaceOff(form: UpdateForm): boolean {
  return form.httpProxyImageAction !== 'remove' && changesHttpProxy(form);
}

export function workspaceNamespaceUpdate(form: UpdateForm): boolean | undefined {
  if (form.httpProxyImageAction === 'set') return false;
  if (!form.changeWorkspaceNamespace) return undefined;
  return !httpProxyRequiresNamespaceOff(form) && form.workspaceNamespace;
}
