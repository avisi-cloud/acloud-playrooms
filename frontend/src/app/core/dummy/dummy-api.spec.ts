import type { dummyApi as DummyApi } from './dummy-api';

let api: typeof DummyApi;
let playhouse: string;
beforeEach(async () => {
  vi.resetModules();
  history.replaceState({}, '', '/rooms');
  api = (await import('./dummy-api')).dummyApi;
  playhouse = await api.getCachedPlayhouse();
});
afterEach(() => history.replaceState({}, '', '/rooms'));

it.each([
  ['1', 1],
  ['3', 3],
  ['10', 10],
  ['unexpected', 6],
] as const)('loads the requested room-count preview %s', async (scenario, count) => {
  history.replaceState({}, '', `/rooms?rooms=${scenario}`);
  vi.resetModules();
  const { dummyApi } = await import('./dummy-api');
  await expect(dummyApi.listPlayrooms({ Playhouse: playhouse })).resolves.toHaveLength(count);
});

it('simulates a session failure and a forced list retry', async () => {
  history.replaceState({}, '', '/rooms?failure=session');
  await expect(api.listPlayrooms({ Playhouse: playhouse })).rejects.toThrow('session not active');
  await expect(
    api.listPlayrooms({ Playhouse: playhouse, ForceInstall: true }),
  ).resolves.not.toHaveLength(0);
});

it('simulates an outdated room failure and its update', async () => {
  history.replaceState({}, '', '/rooms?failure=outdated');
  const input = { Name: 'review-payments', Playhouse: playhouse };
  await expect(api.startPlayroom('start', input)).rejects.toThrow(
    'missing the latest security hardening',
  );
  await api.updatePlayroom('update', input);
  const rooms = await api.listPlayrooms({ Playhouse: playhouse });
  expect(rooms.find((room) => room.Name === input.Name)?.Outdated).toBe(false);
});

it('simulates a privileged image failure without losing the ability to create', async () => {
  history.replaceState({}, '', '/rooms?failure=privileged');
  const input = { Name: 'fix-demo', Playhouse: playhouse, Image: 'opencode' };
  await expect(api.createPlayroom('create', input)).rejects.toThrow(
    'requires a privileged playroom',
  );
  await api.createPlayroom('retry', { ...input, Privileged: true });
  expect(
    (await api.listPlayrooms({ Playhouse: playhouse })).some((room) => room.Name === input.Name),
  ).toBe(true);
});

it('lists the idle timeout a new room received from the default or an override', async () => {
  await api.setPlayroomDefault('default', 'idle-timeout', '4h');
  await api.createPlayroom('default-create', { Name: 'default-idle', Playhouse: playhouse });
  await api.createPlayroom('custom-create', {
    Name: 'custom-idle',
    Playhouse: playhouse,
    IdleTimeout: '90m',
  });
  await api.createPlayroom('never-create', {
    Name: 'never-idle',
    Playhouse: playhouse,
    IdleTimeout: 'off',
  });
  await api.createPlayroom('ephemeral-create', {
    Name: 'ephemeral-idle',
    Playhouse: playhouse,
    Ephemeral: true,
  });
  const rooms = await api.listPlayrooms({ Playhouse: playhouse });
  expect(rooms.find((room) => room.Name === 'default-idle')?.Idle).toMatchObject({
    State: 'on',
    Timeout: '4h',
  });
  expect(rooms.find((room) => room.Name === 'custom-idle')?.Idle).toMatchObject({
    State: 'on',
    Timeout: '90m',
  });
  expect(rooms.find((room) => room.Name === 'never-idle')?.Idle).toMatchObject({
    State: 'off',
    Timeout: '',
  });
  expect(rooms.find((room) => room.Name === 'ephemeral-idle')?.Idle).toBeUndefined();
});

it('refreshes an updated idle timeout and applies the default to a room that never had one', async () => {
  const name = 'api-development';
  await api.updatePlayroom('timeout', { Name: name, Playhouse: playhouse, IdleTimeout: '4h' });
  const legacy = 'workspace-with-a-long-name-for-layout-experiments';
  await api.setPlayroomDefault('default', 'idle-timeout', '90m');
  await api.updatePlayroom('enable', { Name: legacy, Playhouse: playhouse });
  const rooms = await api.listPlayrooms({ Playhouse: playhouse });
  expect(rooms.find((room) => room.Name === name)?.Idle).toMatchObject({
    State: 'on',
    Timeout: '4h',
  });
  expect(rooms.find((room) => room.Name === legacy)?.Idle).toMatchObject({
    State: 'on',
    Timeout: '90m',
  });
});

it('previews and simulates allow-current-ip without contacting a real backend', async () => {
  const input = { Name: playhouse, AllowCurrentIP: true };
  expect(await api.previewUpdatePlayhouse(input)).toContain('--allow-current-ip');
  await expect(api.updatePlayhouse('allow-ip', input)).resolves.toBeUndefined();
  await expect(
    api.connectPlayroom({ Name: 'api-development', Playhouse: playhouse, Via: 'nodeport' }),
  ).resolves.toBeUndefined();
});

describe('Dummy environment presence', () => {
  it('reports the API key of the Claude Code images as set only when the login shell is read', async () => {
    expect(await api.getEnvironmentPresence(['ANTHROPIC_API_KEY'], false)).toEqual([
      { Key: 'ANTHROPIC_API_KEY', Set: false },
    ]);
    expect(await api.getEnvironmentPresence(['ANTHROPIC_API_KEY'], true)).toEqual([
      { Key: 'ANTHROPIC_API_KEY', Set: true },
    ]);
  });

  it('simulates login-shell presence without exposing any values', async () => {
    const entries = ['DEMO_API_KEY', 'MISSING_KEY', 'INLINE=example'];
    expect(await api.getEnvironmentPresence(entries, false)).toEqual([
      { Key: 'DEMO_API_KEY', Set: false },
      { Key: 'MISSING_KEY', Set: false },
    ]);
    expect(await api.getEnvironmentPresence(entries, true)).toEqual([
      { Key: 'DEMO_API_KEY', Set: true },
      { Key: 'MISSING_KEY', Set: false },
    ]);
  });
});

it('receives simulated deep links until unsubscribed', () => {
  const handler = vi.fn();
  const unsubscribe = api.onDeepLink(handler);
  window.dispatchEvent(
    new CustomEvent('dummy:deep-link', { detail: 'acloud-playrooms://rooms/ph/demo' }),
  );
  expect(handler).toHaveBeenCalledWith('acloud-playrooms://rooms/ph/demo');
  unsubscribe();
  window.dispatchEvent(new CustomEvent('dummy:deep-link', { detail: 'ignored' }));
  expect(handler).toHaveBeenCalledTimes(1);
});

it('stores templates separately from returned copies and refuses environment values', async () => {
  const templates = await api.getPlayroomTemplates();
  expect(templates[0].name).toBe('Web development');
  templates[0].name = 'Saved';
  await api.savePlayroomTemplates(templates);
  templates[0].name = 'Not saved';
  expect((await api.getPlayroomTemplates())[0].name).toBe('Saved');
  templates[0].options.env = ['TOKEN=value'];
  await expect(api.savePlayroomTemplates(templates)).rejects.toThrow('keys, never values');
  expect((await api.getPlayroomTemplates())[0].options.env).toEqual([]);
});

it('simulates app and Homebrew updates while respecting the app check switch', async () => {
  history.replaceState({}, '', '/rooms?updates=available');
  expect(await api.checkUpdates(true)).toEqual({
    AppVersion: '0.30.0',
    AcloudVersion: '0.41.0',
    AcloudChannel: 'stable',
  });
  expect(await api.checkUpdates(false)).toEqual({
    AppVersion: '',
    AcloudVersion: '0.41.0',
    AcloudChannel: 'stable',
  });
  history.replaceState({}, '', '/rooms?updates=available&channel=beta');
  expect(await api.checkUpdates(false)).toEqual({
    AppVersion: '',
    AcloudVersion: '0.42.0-beta.2',
    AcloudChannel: 'beta',
  });
  history.replaceState({}, '', '/rooms');
  expect(await api.checkUpdates(true)).toEqual({
    AppVersion: '',
    AcloudVersion: '',
    AcloudChannel: 'stable',
  });
});

it.each([
  ['older', '0.39.0', true, false],
  ['newer', '0.43.0', false, true],
] as const)(
  'keeps the %s compatibility fixture after navigation',
  async (scenario, version, older, newer) => {
    vi.resetModules();
    history.replaceState({}, '', `/rooms?compatibility=${scenario}`);
    const { dummyApi } = await import('./dummy-api');
    history.replaceState({}, '', '/settings/about');

    await expect(dummyApi.getAcloudVersion()).resolves.toBe(version);
    await expect(dummyApi.getAcloudBinaryStatus()).resolves.toMatchObject({ Version: version });
    await expect(dummyApi.getAcloudCompatibility()).resolves.toMatchObject({
      RunningVersion: version,
      RunningVersionIsOlderThanMinimum: older,
      RunningVersionIsNewerThanVerified: newer,
    });
  },
);

it.each([
  ['before-042', '0.41.0', false, false],
  ['mixed', '0.41.0', false, true],
] as const)(
  'plays acloud 0.41 without the 0.42 features in the %s compatibility fixture',
  async (scenario, version, available, mixed) => {
    vi.resetModules();
    history.replaceState({}, '', `/rooms?compatibility=${scenario}`);
    const { dummyApi } = await import('./dummy-api');

    const compatibility = await dummyApi.getAcloudCompatibility();
    expect(compatibility.RunningVersion).toBe(version);
    expect(compatibility.Features.HTTPProxy).toMatchObject({
      Available: available,
      Hint: 'Needs acloud 0.42 or later',
    });
    expect(compatibility.Features.CredentialStore.Available).toBe(available);
    expect(compatibility.ConfigHasCredentialStoreItemsForNewerAcloud).toBe(mixed);
    expect(compatibility.Explanation.includes('credential store')).toBe(mixed);
  },
);

it('plays an acloud with every feature by default', async () => {
  vi.resetModules();
  history.replaceState({}, '', '/rooms');
  const { dummyApi } = await import('./dummy-api');

  const compatibility = await dummyApi.getAcloudCompatibility();
  expect(compatibility.Features.HTTPProxy.Available).toBe(true);
  expect(compatibility.Features.CredentialStore.Available).toBe(true);
});

it('illustrates Git token status and the unavailable-token remedy without credentials', async () => {
  const available = await api.checkGitTokens(['https://github.com/team/repo'], []);
  expect(available).toEqual({
    Presence: [
      { Repository: 'https://github.com/team/repo', Provider: 'GitHub', Status: 'passed from gh' },
    ],
    Problem: '',
  });
  const repository = 'https://gitlab-unavailable.example/team/repo';
  const unavailable = await api.checkGitTokens([repository], []);
  expect(unavailable.Presence[0].Status).toBe('not available');
  expect(unavailable.Problem).toContain('glab auth login');
  const manual = await api.checkGitTokens([repository], ['GITLAB_TOKEN=fake-private-token']);
  expect(manual.Presence[0].Status).toBe('forwarded manually');
  expect(manual.Problem).toBe('');
  expect(JSON.stringify(manual)).not.toContain('fake-private-token');
});

it('refuses the HTTP proxy combinations the real command refuses', async () => {
  const input = { Name: 'proxied-demo', Playhouse: playhouse, HTTPProxyImage: 'proxy:1' };
  await expect(
    api.createPlayroom('create', { ...input, WorkspaceNamespace: true }),
  ).rejects.toThrow('without a workspace namespace');
  await expect(
    api.createPlayroom('create', {
      ...input,
      HTTPProxyCAFile: 'ca.pem',
      HTTPProxyGenerateCADir: '/etc/ca',
    }),
  ).rejects.toThrow('cannot be combined');
  await expect(
    api.updatePlayroom('update', {
      Name: 'review-payments',
      Playhouse: playhouse,
      HTTPProxyImage: 'proxy:1',
      ChangeWorkspaceNamespace: true,
      WorkspaceNamespace: true,
    }),
  ).rejects.toThrow('without a workspace namespace');
  await expect(api.createPlayroom('create', input)).resolves.toBeUndefined();
});

it('previews the HTTP proxy arguments and masks inline values', async () => {
  const input = {
    HTTPProxyImage: 'proxy:1',
    WorkspaceNamespace: false,
    HTTPProxyEnv: ['PROXY_TOKEN=demo-value', 'HOST_TOKEN'],
    HTTPProxyFiles: ['/demo/proxy.conf:/etc/proxy.conf'],
  };
  expect(await api.previewCreatePlayroom({ ...input, HTTPProxyGenerateCADir: '/etc/ca' })).toEqual([
    'dummy-preview',
    'playroom',
    'create',
    '--http-proxy-image',
    'proxy:1',
    '--workspace-namespace=false',
    '--http-proxy-env',
    'PROXY_TOKEN=<redacted>',
    '--http-proxy-env',
    'HOST_TOKEN',
    '--http-proxy-file',
    '/demo/proxy.conf:/etc/proxy.conf',
    '--http-proxy-generate-ca',
    '/etc/ca',
  ]);
  expect(await api.previewCreatePlayroom({ ...input, HTTPProxyCAFile: '/demo/ca.pem' })).toContain(
    '--http-proxy-ca',
  );
});

it('previews clearing each proxy setting with the CLI none value', async () => {
  const update = {
    ChangeHTTPProxyEnv: true,
    ChangeHTTPProxyFiles: true,
    HTTPProxyEnv: [],
    HTTPProxyFiles: [],
    RemoveHTTPProxyCA: true,
  };
  expect(await api.previewUpdatePlayroom(update)).toEqual([
    'dummy-preview',
    'playroom',
    'update',
    '--http-proxy-env',
    'none',
    '--http-proxy-file',
    'none',
    '--http-proxy-ca',
    'none',
  ]);
  expect(await api.previewUpdatePlayroom({ RemoveHTTPProxy: true })).toEqual([
    'dummy-preview',
    'playroom',
    'update',
    '--http-proxy-image',
    'none',
  ]);
});

it('requires both replacement sets to recover a missing proxy configuration', async () => {
  history.replaceState({}, '', '/rooms?failure=proxy-config');
  vi.resetModules();
  const { dummyApi } = await import('./dummy-api');
  const room = { Name: 'api-development', Playhouse: playhouse };
  await expect(dummyApi.updatePlayroom('update', room)).rejects.toThrow('HTTP proxy is missing');
  await expect(
    dummyApi.updatePlayroom('update', { ...room, ChangeHTTPProxyEnv: true }),
  ).rejects.toThrow('HTTP proxy is missing');
  await dummyApi.updatePlayroom('update', {
    ...room,
    ChangeHTTPProxyEnv: true,
    ChangeHTTPProxyFiles: true,
  });
  await expect(dummyApi.updatePlayroom('update', room)).resolves.toBeUndefined();
});

describe('Dummy playroom hold', () => {
  const holdOf = async (name: string) =>
    (await api.listPlayrooms({ Playhouse: playhouse })).find((room) => room.Name === name)?.Idle;

  it('keeps a running room until the hold ends, and clears it again', async () => {
    const before = await holdOf('api-development');
    expect(before?.HoldUntil).toBeNull();

    await api.holdPlayroom('hold', { Name: 'api-development', Playhouse: playhouse, For: '4h' });
    const held = await holdOf('api-development');
    const hours = (Date.parse(String(held?.HoldUntil)) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(3.9);
    expect(hours).toBeLessThanOrEqual(4);
    expect(held?.StopsAt).toBe(held?.HoldUntil);

    await api.holdPlayroom('clear', { Name: 'api-development', Playhouse: playhouse, For: 'off' });
    const cleared = await holdOf('api-development');
    expect(cleared?.HoldUntil).toBeNull();
    expect(Date.parse(String(cleared?.StopsAt))).toBeGreaterThan(Date.now());
  });

  it('saves a hold on a room with idle stop off without moving its stop time', async () => {
    await api.holdPlayroom('hold', { Name: 'integration-tests', Playhouse: playhouse, For: '2h' });
    const idle = await holdOf('integration-tests');
    expect(idle?.State).toBe('off');
    expect(idle?.HoldUntil).not.toBeNull();
    expect(idle?.StopsAt).toBeNull();
  });
});
