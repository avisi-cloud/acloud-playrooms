import { IDLE_TIMEOUT_OFF } from '../../shared/data/playroom-options';
import { idleTimeoutNanoseconds, idleTimeoutProblem } from '../../shared/utils/idle-timeout';
import {
  decodePlayroomTemplates,
  validatePlayroomTemplates,
} from '../../shared/utils/playroom-template';

import { readCache } from '../../shared/utils/cache';
import { DummySchedule } from './schedule';
import { simulateActivity } from './activity-events';
import type { IdleStopDto, ListingDto, OpenAtLoginState } from '../../shared/models';
import type {
  wailsApi as liveApi,
  CredentialStorageKind,
  HealthCheck,
  HealthCheckInput,
  LoginOptions,
  PlayroomCreateInput,
  PlayroomUpdateInput,
} from '../services/wails-api-live';
import { TERMINALS } from '../../shared/data';
import {
  allFeaturesAvailable,
  dummyCurrentLayoutVersion,
  featuresNeedingAcloud042,
  dummyGitTokenUnavailableHost,
  dummyTemplates,
  dummyProxyFileSizes,
  dummyProxyRepairFixture,
  dummyContexts,
  dummyCredentialStorage,
  dummyLoginShellEnvironmentKeys,
  dummyDefaults,
  dummyImages,
  dummyOrganisations,
  dummyPlayhouses,
  dummyClusterDetails,
  dummyClusterVersions,
  dummyUpdateChannels,
  dummyNodePools,
  applyIdleStopPreview,
  dummyRoomsForPreview,
  idleStoppedRoom,
  dummyUser,
} from './fixtures';

const templates = structuredClone(dummyTemplates);
const contexts = structuredClone(dummyContexts);
const organisations = structuredClone(dummyOrganisations);
const storageKinds: Record<string, CredentialStorageKind> = { ...dummyCredentialStorage };
const proxyFileSizes = new Map(Object.entries(dummyProxyFileSizes));

let context = 'development';
let organisation = 'platform';
const initialQuery = new URLSearchParams(location.search);
const dummyEmailUnknown = initialQuery.get('account') === 'unknown-email';
const dummyT3CodeFound = initialQuery.get('t3-code') !== 'missing';
let signedIn = initialQuery.get('failure') !== 'credential-store-login';
let plainTextCredentials = false;
// The desktop app asks macOS; the preview keeps it in memory.
let openAtLogin: OpenAtLoginState = 'off';
const playhouses = structuredClone(dummyPlayhouses);
const rooms = structuredClone(
  dummyRoomsForPreview(new URLSearchParams(location.search).get('rooms')),
);
applyIdleStopPreview(rooms, initialQuery.get('idle'));
const idleStopDelayMs = 3000;
let firstIdleStopRead = 0;
let idleStopDone = false;
const defaults = structuredClone(dummyDefaults);
const scopeKey = () => `${context}/${organisation}`;
// Stands in for the default playhouse in ~/.acloud.yaml, which a terminal can change.
const terminalPlayhouseKey = 'acloud-playroom-gui-dummy-terminal-playhouse';
function terminalPlayhouse(): string {
  const available = playhouses[scopeKey()] ?? [];
  const stored = localStorage.getItem(terminalPlayhouseKey) ?? '';
  return available.some((entry) => entry.Slug === stored) ? stored : (available[0]?.Slug ?? '');
}
const roomKey = (playhouse: string) => `${scopeKey()}/${playhouse}`;
const proxyStateKey = (playhouse: string, name: string) => `${roomKey(playhouse)}/${name}`;
const proxyStates = new Map<string, { image: string; configMissing?: boolean }>();
const workspaceNamespaces = new Set<string>();
if (new URLSearchParams(location.search).get('failure') === 'proxy-config') {
  proxyStates.set(proxyStateKey(dummyProxyRepairFixture.playhouse, dummyProxyRepairFixture.name), {
    image: dummyProxyRepairFixture.image,
    configMissing: true,
  });
}

// Return fresh objects just like a backend read; mutations stay in this page's memory.
async function read<T>(value: T): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, 160));
  return structuredClone(value);
}

// The browser stands in for the native save dialog.
function downloadFile(content: string, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// The browser stands in for the native open dialog.
function chooseFile(accept: string): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.hidden = true;
    const finish = (file?: File) => {
      input.remove();
      resolve(file);
    };
    input.addEventListener('change', () => finish(input.files?.[0]));
    input.addEventListener('cancel', () => finish());
    document.body.append(input);
    input.click();
  });
}

async function unavailable(): Promise<never> {
  throw new Error('Dummy mode: this action is not simulated. No external action was taken.');
}

function findRoom(input: { Name?: string; Playhouse?: string }): ListingDto {
  const room = (rooms[roomKey(input.Playhouse ?? '')] ?? []).find(
    (entry) => entry.Name === input.Name,
  );
  if (!room) throw new Error('Dummy playroom not found in this playhouse.');
  return room;
}

const dummyHoldOff = 'off';

/** The hold as acloud lists it: set until a time, or cleared so the idle timeout decides again. */
function holdDummyRoom(room: ListingDto, duration: string): void {
  const idle = room.Idle;
  if (!idle) throw new Error('This dummy playroom reports no idle stop.');
  const now = Date.now();
  if (duration === dummyHoldOff) {
    const timeoutMinutes = durationInMinutes(idle.Timeout ?? '');
    const lastActivity = idle.LastActivity ? new Date(idle.LastActivity).getTime() : now;
    idle.HoldUntil = null;
    idle.StopsAt =
      idle.State === 'on' && timeoutMinutes
        ? new Date(lastActivity + timeoutMinutes * 60_000).toISOString()
        : null;
    return;
  }
  const holdUntil = new Date(now + (durationInMinutes(duration) ?? 0) * 60_000).toISOString();
  idle.HoldUntil = holdUntil;
  if (idle.State === 'on') idle.StopsAt = holdUntil;
}

/** Whole hours and minutes only, like the fixtures use ("1h", "90m"). */
function durationInMinutes(duration: string): number | null {
  const match = /^(?:(\d+)h)?(?:(\d+)m)?$/.exec(duration);
  if (!match || !duration) return null;
  return Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);
}

/** The two rules of the real command that need no files, so the screens can show their errors. */
function refuseInvalidHttpProxy(
  input: Partial<PlayroomCreateInput | PlayroomUpdateInput>,
  workspaceNamespaceOn: boolean,
): void {
  if (input.HTTPProxyCAFile && input.HTTPProxyGenerateCADir)
    throw new Error('An HTTP proxy CA file and a generated CA cannot be combined; choose one.');
  if (input.HTTPProxyImage && workspaceNamespaceOn)
    throw new Error(
      'An HTTP proxy requires a playroom without a workspace namespace: pods deployed there would bypass the proxy.',
    );
}

function applyRoomSettings(
  room: ListingDto,
  input: Partial<PlayroomCreateInput | PlayroomUpdateInput>,
): void {
  if (input.Image) room.Image = input.Image;
  if (input.Storage) room.DiskSize = input.Storage;
  if (input.CPURequest) room.CPURequest = input.CPURequest;
  if (input.CPULimit) room.CPULimit = input.CPULimit;
  if (input.MemoryRequest) room.MemRequest = input.MemoryRequest;
  if (input.MemoryLimit) room.MemLimit = input.MemoryLimit;
  if (input.Capabilities) room.CapabilityProfile = input.Capabilities;
}

function proxyListArguments(
  flag: '--http-proxy-env' | '--http-proxy-file',
  entries: string[],
): string[] {
  return entries.flatMap((entry) => {
    const equals = entry.indexOf('=');
    const shown =
      flag === '--http-proxy-env' && equals >= 0 && equals < entry.length - 1
        ? entry.slice(0, equals + 1) + '<redacted>'
        : entry;
    return [flag, shown];
  });
}

// These are intentionally labelled illustrations, not the backend's actual argv builder.
async function preview(action: string, input: object): Promise<string[]> {
  const args = ['dummy-preview', ...action.split(' ')];
  for (const [key, value] of Object.entries(input)) {
    if (
      key === 'PassGitTokens' ||
      key === 'ReadVariablesFromLoginShell' ||
      key === 'MissingEnvironmentConfirmed'
    )
      continue;
    if (
      action === 'playroom create' &&
      key === 'WorkspaceNamespace' &&
      !value &&
      'HTTPProxyImage' in input &&
      input.HTTPProxyImage
    ) {
      args.push('--workspace-namespace=false');
      continue;
    }
    if (action === 'playroom update') {
      const update = input as Partial<PlayroomUpdateInput>;
      if (key === 'ChangeWorkspaceNamespace') {
        if (value) args.push(`--workspace-namespace=${Boolean(update.WorkspaceNamespace)}`);
        continue;
      }
      if (key === 'WorkspaceNamespace') continue;
      if (key === 'RemoveHTTPProxy' || key === 'RemoveHTTPProxyCA') {
        if (value)
          args.push(key === 'RemoveHTTPProxy' ? '--http-proxy-image' : '--http-proxy-ca', 'none');
        continue;
      }
      if (key === 'ChangeHTTPProxyEnv' || key === 'ChangeHTTPProxyFiles') {
        if (value) {
          const environment = key === 'ChangeHTTPProxyEnv';
          const entries = environment ? update.HTTPProxyEnv : update.HTTPProxyFiles;
          args.push(
            ...proxyListArguments(
              environment ? '--http-proxy-env' : '--http-proxy-file',
              entries?.length ? entries : ['none'],
            ),
          );
        }
        continue;
      }
    }
    if (key === 'HTTPProxyEnv' || key === 'HTTPProxyFiles') {
      if (action === 'playroom create')
        args.push(
          ...proxyListArguments(
            key === 'HTTPProxyEnv' ? '--http-proxy-env' : '--http-proxy-file',
            value as string[],
          ),
        );
      continue;
    }
    if (key === 'HTTPProxyCAFile' || key === 'HTTPProxyGenerateCADir') {
      if (value)
        args.push(
          key === 'HTTPProxyCAFile' ? '--http-proxy-ca' : '--http-proxy-generate-ca',
          value,
        );
      continue;
    }
    if (key === 'Forwards') continue;
    if (value === '' || value === undefined || value === false || value === null) continue;
    args.push(
      `--${key
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .toLowerCase()}`,
    );
    args.push(
      /secret|key|env/i.test(key)
        ? '[redacted]'
        : typeof value === 'string'
          ? value
          : JSON.stringify(value),
    );
  }
  // Like the backend, forwards go to ssh after `--`.
  const forwards = (input as { Forwards?: { LocalPort: number; RemotePort: number }[] }).Forwards;
  if (action === 'playroom connect' && forwards?.length)
    args.push('--', ...forwards.flatMap((f) => ['-L', `${f.LocalPort}:localhost:${f.RemotePort}`]));
  return read(args);
}

let failNextPlayhousesRead = false;
window.addEventListener('dummy:fail-playhouses-read', () => {
  failNextPlayhousesRead = true;
});

let simulatedFailureUsed = false;
let simulatedFailureScenario = new URLSearchParams(window.location.search).get('failure');
function simulateFailure(
  input: { ForceInstall?: boolean },
  kind: 'session' | 'outdated' | 'privileged',
): void {
  simulatedFailureScenario ??= new URLSearchParams(window.location.search).get('failure');
  if (simulatedFailureUsed || simulatedFailureScenario !== kind) return;
  if (kind === 'session' && input.ForceInstall) {
    simulatedFailureUsed = true;
    return;
  }
  simulatedFailureUsed = true;
  if (kind === 'session') throw new Error('ensure local kubeconfig: session not active');
  if (kind === 'outdated')
    throw new Error(
      'playroom "demo" is missing the latest security hardening; run acloud playroom update demo --playhouse demo to apply it (the playroom restarts)',
    );
  throw new Error(
    "image \"claude-code-dind\" runs a Docker daemon and requires a privileged playroom (--privileged at create); use 'claude-code' (or 'claude-code-rootless') for an unprivileged playroom",
  );
}

// What the backend attaches to a failed command, as the frontend receives it.
function credentialStoreFailure(): Error {
  return Object.assign(
    new Error(
      'store the access token of context "development": no secret service is running\nTo store it in plain text in the config file instead, log in with: acloud --context development auth login --insecure-storage',
    ),
    {
      cause: {
        CredentialStore: {
          Kind: 'cannot-store',
          SuggestedCommand: 'acloud --context development auth login --insecure-storage',
        },
      },
    },
  );
}
let credentialStoreAvoided = false;

function simulateLogin(options: Partial<LoginOptions>) {
  if (simulatedFailureScenario?.startsWith('credential-store') && !options.InsecureStorage) {
    throw credentialStoreFailure();
  }
  if (options.NewContext) {
    const { Name, Organisation } = options.NewContext;
    if (contexts.some((entry) => entry.Name === Name)) {
      throw new Error(`A context named "${Name}" already exists.`);
    }
    contexts.push({ Name, Organisation });
    organisations[Name] = [{ Slug: Organisation, Name: Organisation }];
    context = Name;
    organisation = Organisation;
  }
  if (options.ExistingContext && context !== options.ExistingContext) {
    throw new Error('The active dummy context changed.');
  }
  credentialStoreAvoided = true;
  plainTextCredentials =
    options.InsecureStorage === true || storageKinds[context] === 'plain-text-by-choice';
  storageKinds[context] = plainTextCredentials ? 'plain-text-by-choice' : 'credential-store';
  signedIn = true;
}

const binaryStatus = {
  Path: '/dummy/bin/acloud',
  Source: 'path',
  Found: true,
  Version: '0.39.0',
  Message: 'Simulated installation for UI development.',
  ConfiguredPath: '',
  EnvironmentOverride: false,
};
const allLocalToolsInstalled =
  new URLSearchParams(window.location.search).get('local-tools') === 'installed';

const compatibilityScenario = new URLSearchParams(window.location.search).get('compatibility');
// The dummy plays an acloud with every feature; ?compatibility=before-042 and =mixed play 0.41.
const compatibilityWarning =
  compatibilityScenario === 'older'
    ? {
        RunningVersion: '0.39.0',
        RunningVersionIsOlderThanMinimum: true,
        RunningVersionIsNewerThanVerified: false,
        Features: featuresNeedingAcloud042,
        Explanation:
          'This interface needs acloud 0.40.0 or later, and you are running 0.39.0. Some screens run commands your acloud does not have yet. Upgrade it with: brew upgrade --cask acloud',
      }
    : compatibilityScenario === 'newer'
      ? {
          RunningVersion: '0.43.0',
          RunningVersionIsOlderThanMinimum: false,
          RunningVersionIsNewerThanVerified: true,
          Explanation:
            'This interface was checked against acloud 0.42.0, and you are running 0.43.0. Anything added to the CLI since then may be missing from these screens. Commands themselves are unaffected — they run the real acloud.',
        }
      : compatibilityScenario === 'before-042'
        ? { RunningVersion: '0.41.0', Features: featuresNeedingAcloud042 }
        : compatibilityScenario === 'mixed'
          ? {
              RunningVersion: '0.41.0',
              Features: featuresNeedingAcloud042,
              ConfigHasCredentialStoreItemsForNewerAcloud: true,
              Explanation:
                'Your acloud config keeps credentials in the system credential store, and acloud 0.41.0 does not know it: it removes those items from the config when it saves, and you would have to sign in again. Upgrade it with: brew upgrade --cask acloud',
            }
          : null;

const idleStopAvailable = (compatibilityWarning?.Features ?? allFeaturesAvailable).IdleStop
  .Available;

function dummyDefaultIdleTimeout(): string | undefined {
  return defaults.find((entry) => entry.Key === 'idle-timeout')?.Value;
}

function dummyIdleStopForTimeout(timeout: string, previous?: IdleStopDto | null): IdleStopDto {
  const duration = idleTimeoutNanoseconds(timeout);
  const lastActivity = previous?.LastActivity ?? new Date().toISOString();
  const holdUntil = previous?.HoldUntil ?? null;
  const deadline =
    duration === undefined
      ? null
      : new Date(
          Math.max(
            new Date(lastActivity).getTime() + Number(duration / 1_000_000n),
            holdUntil ? new Date(holdUntil).getTime() : 0,
          ),
        ).toISOString();
  return {
    State: timeout === IDLE_TIMEOUT_OFF ? 'off' : 'on',
    Timeout: timeout === IDLE_TIMEOUT_OFF ? '' : timeout,
    LastActivity: duration === undefined ? null : lastActivity,
    LastReason: duration === undefined ? '' : (previous?.LastReason ?? ''),
    HoldUntil: holdUntil,
    StopsAt: previous?.StoppedAt ? null : deadline,
    StoppedAt: previous?.StoppedAt ?? null,
  };
}

// One result per check, like local.CheckHealth; the editor check fails so the preview shows a fix.
function simulateHealthChecks(input: Partial<HealthCheckInput>): HealthCheck[] {
  const terminal = TERMINALS.find((entry) => entry.id === (input.Terminal || 'terminal'));
  const check = (fields: Partial<HealthCheck>): HealthCheck =>
    ({ Fix: '', Command: '', Action: '', Status: 'passed', ...fields }) as HealthCheck;
  return [
    check({
      Key: 'acloud',
      Name: 'acloud',
      Explanation: `acloud ${binaryStatus.Version} at ${binaryStatus.Path}. Simulated.`,
    }),
    signedIn
      ? check({
          Key: 'sign-in',
          Name: 'Signed in to Acloud',
          Explanation: [
            dummyEmailUnknown ? 'Signed in (demo-user).' : `Signed in as ${dummyUser}.`,
            plainTextCredentials ? 'Credentials are stored in plain text.' : '',
          ]
            .filter(Boolean)
            .join(' '),
        })
      : check({
          Key: 'sign-in',
          Name: 'Signed in to Acloud',
          Status: 'failed',
          Explanation: 'The current acloud context has no stored credentials.',
          Fix: 'Sign in.',
          Command: 'acloud auth login',
          Action: 'sign-in',
        }),
    check({ Key: 'ssh-key', Name: 'SSH public key', Explanation: 'Found ~/.ssh/id_ed25519.pub.' }),
    input.CheckTailscale
      ? check({
          Key: 'tailscale',
          Name: 'Tailscale',
          Explanation: 'Tailscale 1.80.0 is logged in.',
        })
      : check({
          Key: 'tailscale',
          Name: 'Tailscale',
          Status: 'skipped',
          Explanation: 'Not needed: this playhouse does not use Tailscale.',
        }),
    terminal
      ? check({
          Key: 'terminal',
          Name: 'Terminal app',
          Explanation: `${terminal.label} found. Simulated.`,
        })
      : check({
          Key: 'terminal',
          Name: 'Terminal app',
          Status: 'unknown',
          Explanation: `"${input.Terminal}" is not a terminal this app knows.`,
        }),
    input.Editor === 'vscode'
      ? check({
          Key: 'editor',
          Name: 'Editor',
          Status: 'failed',
          Explanation: 'VS Code is installed, but the Remote - SSH extension is not.',
          Fix: 'Install the Remote - SSH extension.',
          Command: 'code --install-extension ms-vscode-remote.remote-ssh',
        })
      : check({
          Key: 'editor',
          Name: 'Editor',
          Explanation: 'Opens through JetBrains Gateway. Simulated.',
        }),
  ];
}

const schedule = new DummySchedule(
  () =>
    Object.entries(rooms)
      .filter(
        ([key]) =>
          key === roomKey(readCache().lastPlayhouse || playhouses[scopeKey()]?.[0]?.Slug || ''),
      )
      .flatMap(([key, entries]) =>
        entries
          .filter((room) => room.Owner === dummyUser && room.Status === 'Ready')
          .map((room) => ({
            Key: `${key}/${room.Name}`,
            Name: room.Name!,
            Playhouse: key.slice(scopeKey().length + 1),
          })),
      ),
  (room) => dummyApi.stopPlayroom(crypto.randomUUID(), room),
);
const scheduleKey = (playhouse: string, name: string) => `${roomKey(playhouse)}/${name}`;

// An exhaustive adapter: dummy mode never imports a live backend implementation at runtime.
const simulatedApi: typeof liveApi = {
  pickHttpProxyFile: async (certificate) => {
    const file = await chooseFile(certificate ? '.pem,.crt,.cer' : '');
    if (!file) return '';
    const path = '/demo/' + file.name;
    proxyFileSizes.set(path, file.size);
    return path;
  },
  httpProxyFileSizes: (paths) =>
    read(
      Object.fromEntries(
        paths.flatMap((path) =>
          proxyFileSizes.has(path) ? [[path, proxyFileSizes.get(path)!]] : [],
        ),
      ),
    ),
  getPlayroomTemplates: () => read(templates),
  savePlayroomTemplates: async (updated) => {
    validatePlayroomTemplates(updated);
    templates.splice(0, templates.length, ...structuredClone(updated));
  },
  exportPlayroomTemplate: async (template) => {
    validatePlayroomTemplates([template]);
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ version: 1, templates: [template] }, null, 2)], {
        type: 'application/json',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'playroom-template.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  importPlayroomTemplates: () =>
    new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.addEventListener('cancel', () => resolve([]), { once: true });
      input.addEventListener(
        'change',
        () => {
          const file = input.files?.[0];
          if (!file) {
            resolve([]);
            return;
          }
          void file
            .text()
            .then((content) => resolve(decodePlayroomTemplates(content)))
            .catch(reject);
        },
        { once: true },
      );
      input.click();
    }),
  setSchedulePlayhouse: async () => undefined,
  getScheduleSettings: () => read(schedule.settings),
  setScheduleSettings: async (settings) => {
    schedule.configure(settings);
  },
  getRoomKeepRunning: (playhouse, name) =>
    read(schedule.kept.includes(scheduleKey(playhouse, name))),
  setRoomKeepRunning: async (playhouse, name, keep) => {
    schedule.keep(scheduleKey(playhouse, name), keep);
  },
  getScheduleNotices: () => read(schedule.notices),
  runScheduleAction: (id, action) => schedule.act(id, action),
  onScheduleNotice: (receive) => schedule.subscribe(receive),
  checkGitTokens: async (repositories, entries) => ({
    Presence: repositories
      .filter((repository) => repository.trim())
      .map((repository) => {
        const github = repository.includes('github.com/');
        const manual = entries.some((entry) =>
          (github ? ['GITHUB_TOKEN', 'GH_TOKEN'] : ['GITLAB_TOKEN']).includes(
            entry.split('=')[0].trim(),
          ),
        );
        return {
          Repository: repository,
          Provider: github ? 'GitHub' : 'GitLab',
          Status: manual
            ? 'forwarded manually'
            : repository.includes(dummyGitTokenUnavailableHost)
              ? 'not available'
              : github
                ? 'passed from gh'
                : 'passed from glab',
        };
      }),
    Problem:
      repositories.some((repository) => repository.includes(dummyGitTokenUnavailableHost)) &&
      !entries.some((entry) => entry.split('=')[0].trim() === 'GITLAB_TOKEN')
        ? 'GitLab token not available; run glab auth login --hostname ' +
          dummyGitTokenUnavailableHost +
          ', or turn off passing Git tokens in Settings'
        : '',
  }),
  getEnvironmentPresence: async (entries, readVariablesFromLoginShell) => {
    if (new URLSearchParams(window.location.search).get('presence') === 'failed') {
      throw new Error('Dummy mode: the presence check was made to fail with ?presence=failed.');
    }
    return read(
      entries
        .filter((entry) => entry.trim() && !entry.includes('='))
        .map((entry) => ({
          Key: entry.trim(),
          Set: readVariablesFromLoginShell && dummyLoginShellEnvironmentKeys.includes(entry.trim()),
        })),
    );
  },
  checkUpdates: (checkApp: boolean) => {
    const query = new URLSearchParams(window.location.search);
    const available = query.get('updates') === 'available';
    const beta = query.get('channel') === 'beta';
    return read({
      AppVersion: available && checkApp ? '0.30.0' : '',
      AcloudVersion: available ? (beta ? '0.42.0-beta.2' : '0.41.0') : '',
      AcloudChannel: beta ? 'beta' : 'stable',
    });
  },
  getAppVersion: () => read('0.29.1+dummy'),
  exportActivityLog: async (content: string): Promise<void> =>
    downloadFile(content, 'activity-log.txt', 'text/plain;charset=utf-8'),
  exportSettings: async (content: string): Promise<void> =>
    downloadFile(content, 'acloud-playrooms-settings.json', 'application/json'),
  readSettingsToImport: () =>
    chooseFile('application/json,.json').then((file) => file?.text() ?? ''),
  getAcloudVersion: () => read(dummyAcloudVersion()),
  isLoggedIn: () => read(signedIn),
  getCachedPlayhouse: () => read(terminalPlayhouse()),
  usePlayhouse: async (slug: string) => {
    localStorage.setItem(terminalPlayhouseKey, slug);
  },
  getCurrentUserEmail: () => read(signedIn && !dummyEmailUnknown ? dummyUser : ''),
  getCurrentUserName: () => read(signedIn ? 'demo-user' : ''),
  getToolStatuses: () =>
    read([
      {
        Name: 'SSH',
        Command: 'ssh',
        State: 'installed',
        Path: '/dummy/bin/ssh',
        Message: 'Simulated installed tool',
      },
      {
        Name: 'Tailscale',
        Command: 'tailscale',
        State: 'installed',
        Path: '/dummy/bin/tailscale',
        Message: 'Simulated installed tool',
      },
      {
        Name: 'VS Code',
        Command: 'code',
        State: allLocalToolsInstalled ? 'installed' : 'missing',
        Path: allLocalToolsInstalled ? '/dummy/bin/code' : '',
        Message: allLocalToolsInstalled ? 'Simulated installed tool' : 'Simulated missing tool',
      },
    ]),
  getAcloudCompatibility: () =>
    read({
      RunningVersion: dummyAcloudVersion(),
      VerifiedVersion: '0.42.0',
      MinimumVersion: '0.40.0',
      RunningVersionIsNewerThanVerified: false,
      RunningVersionIsOlderThanMinimum: false,
      ConfigHasCredentialStoreItemsForNewerAcloud: false,
      Features: allFeaturesAvailable,
      Explanation: '',
      ...compatibilityWarning,
    }),
  checkHealth: (input) => read(simulateHealthChecks(input)),
  getAcloudBinaryStatus: () => read({ ...binaryStatus, Version: dummyAcloudVersion() }),
  setAcloudBinary: unavailable,
  clearAcloudBinary: unavailable,
  browseForAcloudBinary: unavailable,
  getTailscaleBinaryStatus: () =>
    read({
      Path: '/dummy/bin/tailscale',
      Source: 'path',
      Found: true,
      Version: '1.80.0',
      Message: 'Simulated installation',
      ConfiguredPath: '',
    }),
  setTailscaleBinary: unavailable,
  clearTailscaleBinary: unavailable,
  browseForTailscaleBinary: unavailable,
  getT3CodePathStatus: () =>
    read(
      dummyT3CodeFound
        ? {
            Path: '/Applications/T3 Code (Beta).app',
            Source: 'known-location',
            Found: true,
            Version: '0.1.2',
            Message: 'Simulated installation',
            ConfiguredPath: '',
            IsApplication: true,
          }
        : {
            Path: '',
            Source: 'none',
            Found: false,
            Version: '',
            Message: 'Not installed in this sample environment.',
            ConfiguredPath: '',
            IsApplication: false,
          },
    ),
  setT3CodePath: unavailable,
  clearT3CodePath: unavailable,
  browseForT3CodePath: unavailable,
  getOperatingSystem: () => read('darwin'),
  // The browser preview has no native window to theme.
  setWindowTitle: async (title) => {
    document.title = title;
  },
  sendDesktopNotification: async (title, target) => {
    console.info('Dummy desktop notification', title, target);
  },
  setDockBadge: async (count) => {
    console.info('Dummy Dock badge', count);
  },
  onDeepLink: (handler: (url: string) => void) => {
    const receive = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') {
        event.preventDefault();
        handler(event.detail);
      }
    };
    window.addEventListener('dummy:deep-link', receive);
    return () => window.removeEventListener('dummy:deep-link', receive);
  },
  onDesktopNotificationClick: () => () => undefined,
  setMenuBarRooms: async (rooms) => {
    console.info('Dummy menu bar rooms', rooms);
  },
  setKeepRunningInMenuBar: async (keepRunning, choiceMade) => {
    console.info('Dummy keep running in the menu bar', keepRunning, { choiceMade });
  },
  onWindowCloseChoice: (handler) => {
    const receive = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'boolean') handler(event.detail);
    };
    window.addEventListener('dummy:window-close-choice', receive);
    return () => window.removeEventListener('dummy:window-close-choice', receive);
  },
  showMainWindow: () => Promise.resolve(),
  onMenuBarAction: () => () => undefined,
  getOpenAtLogin: () => read(openAtLogin),
  setOpenAtLogin: async (open) => {
    console.info('Dummy open at login', open);
    openAtLogin = open ? 'on' : 'off';
  },
  onMenuAction: () => () => undefined,
  setWindowTheme: () => Promise.resolve(),
  openUrlInDefaultBrowser: async (url) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  },
  loginWithTerminal: async (_terminal, options) => {
    await read(null);
    simulateLogin(options);
  },
  loginWithToken: (id, options, token) =>
    simulateActivity(id, ['auth', 'login', '--personal-access-token', '<redacted>'], async () => {
      if (!token.trim()) throw new Error('Enter a personal access token.');
      simulateLogin(options);
    }),
  logout: async () => {
    signedIn = false;
    plainTextCredentials = false;
    storageKinds[context] = 'signed-out';
  },
  cancelOperation: () => read(false),
  listOrganisations: () => read(organisations[context] ?? []),
  getCurrentOrganisation: () => read(organisation),
  switchOrganisation: async (_operationId, slug) => {
    if (!(organisations[context] ?? []).some((entry) => entry.Slug === slug))
      throw new Error('Unknown dummy organisation.');
    await read(null);
    organisation = slug;
  },
  listContexts: () =>
    read(
      contexts.map((entry) => ({
        ...entry,
        Organisation: entry.Name === context ? organisation : entry.Organisation,
      })),
    ),
  getCurrentContext: () => read(context),
  switchContext: async (_operationId, name) => {
    const entry = contexts.find((entry) => entry.Name === name);
    if (!entry) throw new Error('Unknown dummy context.');
    await read(null);
    context = name;
    organisation = entry.Organisation;
    signedIn = storageKinds[name] !== 'signed-out';
    plainTextCredentials = storageKinds[name] === 'plain-text-by-choice';
  },
  getCredentialStorage: () =>
    read({
      StoreName: 'Secret Service',
      Contexts: contexts.map((entry) => ({
        Context: entry.Name,
        Storage: storageKinds[entry.Name] ?? 'unknown',
      })),
    }),
  moveCredentialsToSystemStore: (id) => {
    const warning =
      'Warning: user "unused-user" still has credentials in plain text in the config file, but no context uses it; remove that user from the config file.';
    return simulateActivity(
      id,
      ['config', 'set-credential-store', 'system'],
      async () => {
        for (const name of Object.keys(storageKinds)) {
          if (
            storageKinds[name] === 'plain-text' ||
            storageKinds[name] === 'plain-text-by-choice'
          ) {
            storageKinds[name] = 'credential-store';
          }
        }
        plainTextCredentials = false;
        return [warning];
      },
      [warning],
    );
  },
  listPlayroomImages: () => read(dummyImages),
  searchGitLabRepositories: (text: string) => {
    const needle = text.trim().toLowerCase();
    const projects = needle
      ? dummyGitLabProjects.filter((project) =>
          `${project.Path} ${project.Description}`.toLowerCase().includes(needle),
        )
      : [];
    return read({ Available: true, Host: 'gitlab.example.com', Message: '', Projects: projects });
  },
  searchGitHubRepositories: (text: string) => {
    const needle = text.trim().toLowerCase();
    const repositories = needle
      ? dummyGitHubRepositories.filter((repository) =>
          `${repository.Path} ${repository.Description}`.toLowerCase().includes(needle),
        )
      : [];
    return read({
      Available: true,
      Host: 'github.com',
      Message: '',
      Repositories: repositories,
    });
  },
  listGitBranches: (cloneUrl: string) => {
    // Only the sample hosts of the repo picker have branches, like a CLI logged in to them.
    const known =
      cloneUrl.startsWith('https://gitlab.example.com/') ||
      cloneUrl.startsWith('https://github.com/');
    return read({
      Available: known,
      Message: '',
      DefaultBranch: known ? 'main' : '',
      Branches: known ? dummyGitBranches : [],
      Truncated: false,
    });
  },
  listPlayhouses: async () => {
    if (failNextPlayhousesRead) {
      failNextPlayhousesRead = false;
      throw new Error('Could not reach the server; check your connection and try again.');
    }
    return read(playhouses[scopeKey()] ?? []);
  },
  getPlayhouseCluster: async (identity) => {
    const playhouse = playhouses[scopeKey()]?.find((entry) => entry.Identity === identity);
    if (!playhouse) throw new Error('Playhouse is unavailable in this organisation.');
    return read(dummyClusterDetails(playhouse));
  },
  listPlayhouseNodePools: async (identity) => {
    if (!playhouses[scopeKey()]?.some((entry) => entry.Identity === identity))
      throw new Error('Playhouse is unavailable in this organisation.');
    return read(dummyNodePools[identity] ?? []);
  },
  listClusterVersions: () => read(dummyClusterVersions),
  listUpdateChannels: () => read(dummyUpdateChannels),
  listCloudAccounts: () =>
    read([
      {
        Identity: 'demo-account',
        DisplayName: 'Demo AWS account',
        Provider: 'aws',
        RegionSlugs: ['eu-west-1', 'eu-central-1'],
      },
    ]),
  listEnvironments: () =>
    read([
      { Slug: 'development', Name: 'Development', Description: 'Sample development environment' },
    ]),
  createPlayhouse: async (_operationId, input) => {
    const slug = input.Name?.startsWith('playhouse-') ? input.Name : `playhouse-${input.Name}`;
    const entries = (playhouses[scopeKey()] ??= []);
    if (entries.some((entry) => entry.Slug === slug))
      throw new Error('A dummy playhouse with this name already exists.');
    entries.push({
      Slug: slug,
      Identity: `demo-${slug}`,
      Status: 'running',
      Region: input.Region || 'eu-west-1',
      Version: 'v1.34.1',
      Organisation: organisation,
      Environment: input.Environment || 'development',
      Context: context,
      CloudAccount: 'Demo AWS account (aws)',
      LayoutVersion: dummyCurrentLayoutVersion,
      LayoutStatus: 'current',
      HTTPProxySupport: 'supported',
      IdleStopSupport: 'supported',
    });
  },
  deletePlayhouse: async (_operationId, input) => {
    const entries = playhouses[scopeKey()] ?? [];
    const entry = entries.find(
      (entry) => entry.Slug === input.Name || entry.Slug === `playhouse-${input.Name}`,
    );
    if (!entry) throw new Error('Dummy playhouse not found.');
    if ((rooms[roomKey(entry.Slug)] ?? []).length && !input.Force)
      throw new Error('This playhouse still contains dummy playrooms.');
    playhouses[scopeKey()] = entries.filter((candidate) => candidate !== entry);
    delete rooms[roomKey(entry.Slug)];
  },
  updatePlayhouse: async (_operationId, input) => {
    const entry = (playhouses[scopeKey()] ?? []).find(
      (entry) => entry.Slug === input.Name || entry.Slug === `playhouse-${input.Name}`,
    );
    if (!entry) throw new Error('Dummy playhouse not found.');
    entry.LayoutStatus = 'current';
    entry.LayoutVersion = dummyCurrentLayoutVersion;
    entry.HTTPProxySupport = 'supported';
    entry.IdleStopSupport = 'supported';
  },
  listPlayrooms: async (input) => {
    simulateFailure(input, 'session');
    if (simulatedFailureScenario === 'credential-store' && !credentialStoreAvoided)
      throw credentialStoreFailure();
    const listed = rooms[roomKey(input.Playhouse ?? '')] ?? [];
    const idleStopping = listed.find((entry) => entry.Name === 'api-development');
    if (
      initialQuery.get('idle') === 'stopped' &&
      !idleStopDone &&
      idleStopping?.Status === 'Ready'
    ) {
      firstIdleStopRead ||= Date.now();
      if (Date.now() - firstIdleStopRead >= idleStopDelayMs) {
        idleStoppedRoom(idleStopping);
        idleStopDone = true;
      }
    }
    return read(listed);
  },
  createPlayroom: async (_operationId, input) => {
    simulateFailure(input, 'privileged');
    if (!input.Name || !input.Playhouse) throw new Error('Choose a name and a playhouse.');
    refuseInvalidHttpProxy(input, Boolean(input.WorkspaceNamespace));
    if (input.Ephemeral && input.IdleTimeout)
      throw new Error('An ephemeral playroom never stops by itself because that would wipe it.');
    const idleTimeout =
      idleStopAvailable && !input.Ephemeral
        ? input.IdleTimeout || dummyDefaultIdleTimeout()
        : undefined;
    const timeoutProblem = idleTimeoutProblem(idleTimeout);
    if (timeoutProblem) throw new Error(timeoutProblem);
    const entries = (rooms[roomKey(input.Playhouse)] ??= []);
    if (entries.some((entry) => entry.Name === input.Name))
      throw new Error('A dummy playroom with this name already exists.');
    const room: ListingDto = {
      Name: input.Name,
      Owner: dummyUser,
      Status: 'Ready',
      Image: 'opencode',
      SSHHost: `${input.Name}.dummy.example.test`,
      CreatedAt: new Date().toISOString(),
      DiskSize: '20Gi',
      DiskType: input.Ephemeral ? 'ephemeral' : 'persistent',
      ...(idleTimeout ? { Idle: dummyIdleStopForTimeout(idleTimeout) } : {}),
      CPURequest: '250m',
      CPULimit: '4',
      MemRequest: '2Gi',
      MemLimit: '2Gi',
      CapabilityProfile: 'standard',
      CapabilityAdditions: input.CapAdd ?? [],
      Ports: [],
      Outdated: false,
      System: 'linux/amd64',
    };
    applyRoomSettings(room, input);
    entries.push(room);
    const key = proxyStateKey(input.Playhouse, input.Name);
    if (input.WorkspaceNamespace) workspaceNamespaces.add(key);
    if (input.HTTPProxyImage) proxyStates.set(key, { image: input.HTTPProxyImage });
  },
  updatePlayroom: async (_operationId, input) => {
    const room = findRoom(input);
    const legacy = room.Idle?.State === 'no-reporter' && !room.Idle.Timeout;
    const idleTimeout =
      idleStopAvailable && room.DiskType !== 'ephemeral'
        ? input.IdleTimeout || (legacy ? dummyDefaultIdleTimeout() : undefined)
        : undefined;
    const timeoutProblem = idleTimeoutProblem(idleTimeout);
    if (timeoutProblem) throw new Error(timeoutProblem);
    const key = proxyStateKey(input.Playhouse ?? '', input.Name ?? '');
    const proxy = proxyStates.get(key);
    const image = input.RemoveHTTPProxy ? '' : input.HTTPProxyImage || proxy?.image;
    const workspaceNamespace = input.ChangeWorkspaceNamespace
      ? Boolean(input.WorkspaceNamespace)
      : workspaceNamespaces.has(key);
    refuseInvalidHttpProxy({ ...input, HTTPProxyImage: image }, workspaceNamespace);
    if (
      proxy?.configMissing &&
      !input.RemoveHTTPProxy &&
      !(input.ChangeHTTPProxyEnv && input.ChangeHTTPProxyFiles)
    )
      throw new Error(
        "the configuration of this playroom's HTTP proxy is missing: pass both --http-proxy-env and --http-proxy-file again (none if it has none), and --http-proxy-generate-ca if it had a generated CA",
      );
    if (workspaceNamespace) workspaceNamespaces.add(key);
    else workspaceNamespaces.delete(key);
    if (image) proxyStates.set(key, { image });
    else proxyStates.delete(key);
    applyRoomSettings(room, input);
    if (idleTimeout) {
      room.Idle = dummyIdleStopForTimeout(idleTimeout, room.Idle);
      if (room.Status === 'Stopped') room.Idle.StopsAt = null;
    }
    if (input.ChangeCapAdd) room.CapabilityAdditions = input.CapAdd ?? [];
    room.Outdated = false;
  },
  deletePlayroom: async (_operationId, input) => {
    const room = findRoom(input);
    const key = roomKey(input.Playhouse ?? '');
    rooms[key] = rooms[key].filter((entry) => entry !== room);
    const stateKey = proxyStateKey(input.Playhouse ?? '', input.Name ?? '');
    proxyStates.delete(stateKey);
    workspaceNamespaces.delete(stateKey);
  },
  startPlayroom: async (_operationId, input) => {
    simulateFailure(input, 'outdated');
    findRoom(input).Status = 'Ready';
  },
  stopPlayroom: async (_operationId, input) => {
    findRoom(input).Status = 'Stopped';
  },
  holdPlayroom: async (_operationId, input) => {
    holdDummyRoom(findRoom(input), input.For ?? '');
  },
  openPlayroomInEditor: async (_operationId, input) => {
    if (
      !['fast', 'idle', 'missed'].includes(
        new URLSearchParams(window.location.search).get('schedule') ?? '',
      )
    )
      return unavailable();
    findRoom(input);
    schedule.connected(scheduleKey(input.Playhouse ?? '', input.Name ?? ''));
  },
  connectPlayroom: async (input) => {
    simulateFailure(input, 'session');
    findRoom(input);
    schedule.connected(scheduleKey(input.Playhouse ?? '', input.Name ?? ''));
  },
  getPlayroomDefaults: () =>
    read(idleStopAvailable ? defaults : defaults.filter((entry) => entry.Key !== 'idle-timeout')),
  setPlayroomDefault: async (_operationId, key, value) => {
    if (key === 'idle-timeout') {
      const problem = idleTimeoutProblem(value);
      if (problem) throw new Error(problem);
    }
    const entry = defaults.find((entry) => entry.Key === key);
    if (entry) {
      entry.Value = value;
      entry.Source = 'config';
    } else defaults.push({ Key: key, Value: value, Source: 'config', Builtin: '' });
  },
  unsetPlayroomDefault: async (_operationId, key) => {
    const entry = defaults.find((entry) => entry.Key === key);
    if (entry) {
      entry.Value = entry.Builtin;
      entry.Source = 'built-in';
    }
  },
  unsetAllPlayroomDefaults: async () => {
    defaults.forEach((entry) => {
      entry.Value = entry.Builtin;
      entry.Source = 'built-in';
    });
  },
  previewCreatePlayroom: (input) => preview('playroom create', input),
  previewUpdatePlayroom: (input) => preview('playroom update', input),
  previewDeletePlayroom: (input) => preview('playroom delete', input),
  previewOpenPlayroomInEditor: (input) => preview('playroom open', input),
  // Port 8080 is "taken" so the preview shows the warning.
  busyLocalPorts: async (ports) => ports.filter((port) => port === 8080),
  previewConnectPlayroom: (input) => preview('playroom connect', input),
  previewCreatePlayhouse: (input) => preview('playhouse create', input),
  previewDeletePlayhouse: (input) => preview('playhouse delete', input),
  previewUpdatePlayhouse: (input) => preview('playhouse update', input),
  viewAcloudConfig: () =>
    read(`current-context: development
contexts:
  - name: development
    context:
      api: acloud
      user: developer
      organisation: demo
apis:
  - name: acloud
    api:
      url: https://acloud.example
users:
  - name: developer
    user:
      oidc:
        cache:
          credential-store-access-token: development-access-token
          credential-store-refresh-token: development-refresh-token
defaults:
  shell:
    ephemeral: true`),
  openAcloudConfigInEditor: () => read(undefined),
  updateEphemeralShell: (operationId, value, contextName) => {
    const argumentsToRun = ['config', 'ephemeral-shell', value === 'unset' ? '--unset' : value];
    if (contextName) argumentsToRun.push('--context', contextName);
    return simulateActivity(operationId, argumentsToRun, async () =>
      ['dummy-preview', ...argumentsToRun].join(' '),
    );
  },
};

const dummyGitLabProjects = [
  'platform/identity-api|Sign-in and tokens',
  'platform/console|Customer console',
  'platform/admin-console|Internal admin console',
  'platform/platform-api|Public API',
  'platform/state-api|Cluster state',
  'tooling/acloud|The acloud CLI',
  'tooling/acloud-playrooms|Desktop app for playrooms',
  'docs/handbook|Team handbook',
].map((entry) => {
  const [path, description] = entry.split('|');
  return {
    Path: path,
    Description: description,
    CloneURL: `https://gitlab.example.com/${path}.git`,
  };
});

const dummyGitBranches = ['main', 'develop', 'feature/login', 'release/1.2', 'fix/timeout'];

const dummyGitHubRepositories = [
  'avisi-cloud/acloud-playrooms|Desktop app for playrooms',
  'avisi-cloud/terraform-provider-acloud|Avisi Cloud Terraform Provider',
  'avisi-cloud/acloud-cli|The acloud command line',
  'sample-user/dotfiles|My shell setup',
].map((entry) => {
  const [path, description] = entry.split('|');
  return { Path: path, Description: description, CloneURL: `https://github.com/${path}.git` };
});

export const dummyApi: typeof liveApi = {
  ...simulatedApi,
  createPlayroom: (operationId, input) =>
    simulateActivity(
      operationId,
      ['playroom', 'create', input.Name ?? '', ...(input.NoWait ? ['--no-wait'] : [])],
      () => simulatedApi.createPlayroom(operationId, input),
    ),
  updatePlayroom: (operationId, input) =>
    simulateActivity(operationId, ['playroom', 'update', input.Name ?? ''], () =>
      simulatedApi.updatePlayroom(operationId, input),
    ),
  deletePlayroom: (operationId, input) =>
    simulateActivity(operationId, ['playroom', 'delete', input.Name ?? ''], () =>
      simulatedApi.deletePlayroom(operationId, input),
    ),
  startPlayroom: (operationId, input) =>
    simulateActivity(operationId, ['playroom', 'start', input.Name ?? ''], () =>
      simulatedApi.startPlayroom(operationId, input),
    ),
  stopPlayroom: (operationId, input) =>
    simulateActivity(operationId, ['playroom', 'stop', input.Name ?? ''], () =>
      simulatedApi.stopPlayroom(operationId, input),
    ),
  holdPlayroom: (operationId, input) =>
    simulateActivity(
      operationId,
      ['playroom', 'hold', input.Name ?? '', '--for', input.For ?? ''],
      () => simulatedApi.holdPlayroom(operationId, input),
    ),
  openPlayroomInEditor: (operationId, input) =>
    simulateActivity(operationId, ['playroom', 'open', input.Name ?? ''], () =>
      simulatedApi.openPlayroomInEditor(operationId, input),
    ),
  createPlayhouse: (operationId, input) =>
    simulateActivity(operationId, ['playhouse', 'create', input.Name ?? ''], () =>
      simulatedApi.createPlayhouse(operationId, input),
    ),
  deletePlayhouse: (operationId, input) =>
    simulateActivity(operationId, ['playhouse', 'delete', input.Name ?? ''], () =>
      simulatedApi.deletePlayhouse(operationId, input),
    ),
  updatePlayhouse: (operationId, input) =>
    simulateActivity(operationId, ['playhouse', 'update', input.Name ?? ''], () =>
      simulatedApi.updatePlayhouse(operationId, input),
    ),
};

function dummyAcloudVersion(): string {
  if (compatibilityWarning) return compatibilityWarning.RunningVersion;
  const scenario = new URLSearchParams(window.location.search);
  return scenario.get('acloud') === 'older' || scenario.get('updates') === 'available'
    ? '0.40.0'
    : '0.41.0';
}
