// The picker loads the image flavors from the backend at runtime. Only the
// built-in default alias stays here, mirroring pkg/playroom.DefaultImage.
export const DEFAULT_IMAGE = 'opencode';

/** The environment variable an image's tool reads its API key from. */
export type ImageApiKey = 'ANTHROPIC_API_KEY';

/**
 * Which API key each image alias needs, mirroring the aliases in backend/local/images.go.
 * acloud does not report this, so the GUI keeps its own table.
 */
export type ImageAliasWithApiKey = 'claude-code' | 'claude-code-rootless' | 'claude-code-dind';

export const API_KEY_OF_IMAGE_ALIAS: Readonly<Record<ImageAliasWithApiKey, ImageApiKey>> = {
  'claude-code': 'ANTHROPIC_API_KEY',
  'claude-code-rootless': 'ANTHROPIC_API_KEY',
  'claude-code-dind': 'ANTHROPIC_API_KEY',
};

/** An exact alias match only: a registry path or an unknown alias has no known key. */
export function apiKeyOfImage(image: string): ImageApiKey | undefined {
  return Object.hasOwn(API_KEY_OF_IMAGE_ALIAS, image)
    ? API_KEY_OF_IMAGE_ALIAS[image as ImageAliasWithApiKey]
    : undefined;
}

export const EDITORS = [
  { id: 'vscode', label: 'VS Code' },
  { id: 'intellij', label: 'IntelliJ' },
  { id: 'webstorm', label: 'WebStorm' },
] as const;

export const TERMINALS = [
  { id: 'terminal', label: 'Terminal' },
  { id: 'iterm', label: 'iTerm2' },
  { id: 'ghostty', label: 'Ghostty' },
] as const;

/**
 * `--exposure` values, mirroring backend/playroom's Exposure constants. The blank
 * option leaves the flag off, so the playhouse's declared default applies.
 */
export const EXPOSURES = [
  { id: '', label: 'Playhouse default', hint: 'Whatever this playhouse is set up with' },
  {
    id: 'tailscale',
    label: 'Tailscale',
    hint: 'Connect privately from your Mac; needed for forwarded ports',
  },
  {
    id: 'nodeport',
    label: 'NodePort',
    hint: 'SSH over the internet; only where nodes have public IPs',
  },
  {
    id: 'portforward',
    label: 'Port-forward',
    hint: 'Nothing exposed; acloud connects through the cluster API',
  },
] as const;

/** What the playhouse IP allowlist does, said the same way in the create and edit drawers. */
export const IP_ALLOWLIST_HINT =
  'Guards the Kubernetes API and NodePort SSH. While it is empty the API is open and NodePorts are internal only.';

/**
 * `--via` for connect and open. Blank leaves the flag off, so acloud picks the
 * path: your `via` default, then the playhouse's, then the room's own exposure.
 */
export const CONNECTION_PATHS = [
  {
    id: '',
    label: 'Default',
    hint: 'Your default, else the playhouse default, else however this playroom is exposed',
  },
  { id: 'tailscale', label: 'Tailscale', hint: 'Over the tailnet' },
  {
    id: 'nodeport',
    label: 'NodePort',
    hint: "The room's NodePort or NodePort SSH; your IP must be on the playhouse IP allowlist",
  },
  {
    id: 'portforward',
    label: 'Port-forward',
    hint: 'Through the cluster API; works without Tailscale or NodePort access',
  },
] as const;

/**
 * `--default-via` for `playhouse create` and `update`: the path playroom connect
 * and open take when given none. Each drawer puts its own blank entry first.
 */
export const PLAYHOUSE_CONNECTION_PATHS = [
  {
    id: 'nodeport',
    label: 'NodePort',
    hint: 'New playrooms also get NodePort SSH; your IP must be on the IP allowlist',
  },
  { id: 'tailscale', label: 'Tailscale', hint: 'Over the tailnet; only on a Tailscale playhouse' },
  {
    id: 'portforward',
    label: 'Port-forward',
    hint: 'Through the cluster API; works without Tailscale or NodePort access',
  },
] as const;

/** What a playhouse's default connection path does, said alike in the create and edit drawers. */
export const DEFAULT_CONNECTION_PATH_HINT =
  'Used by connect and open when you choose no path. Your own default on the Defaults screen wins, and a playroom a path does not fit falls back to how it is exposed.';

/** `--capabilities` profiles, mirroring backend/playroom's Capabilities constants. */
export const CAPABILITIES = [
  { id: 'minimal', label: 'Minimal', hint: 'Only what login and sudo need' },
  {
    id: 'standard',
    label: 'Standard',
    hint: 'Also lets tools like tcpdump, nmap and some apt packages work',
  },
] as const;

/**
 * `--exposure` for `playhouse create`, which sets the default playrooms inherit.
 * No blank entry, so the form starts on the CLI's own default.
 */
export const PLAYHOUSE_EXPOSURES = [
  {
    id: 'tailscale',
    label: 'Tailscale',
    hint: 'Connect privately from your Mac. Needs a Tailscale organisation and OAuth credentials',
  },
  {
    id: 'nodeport',
    label: 'NodePort',
    hint: 'Free SSH over the internet; only where nodes have public IPs',
  },
  {
    id: 'portforward',
    label: 'Port-forward',
    hint: 'Nothing exposed; acloud connects through the cluster API',
  },
] as const;
