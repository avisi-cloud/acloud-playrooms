import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { listingToRoom, readCache, updateCache } from '../../shared/utils';
import { describeMenuBarRooms, MenuBarService } from './menu-bar';
import { PlayroomConnectService } from './playroom-connect';
import { PlayroomDefaultsService } from './playroom-defaults';
import { PlayroomLifecycleService } from './playroom-lifecycle';
import { PlayroomStateService } from './playroom-state';
import { ScopeService } from './scope';
import { ToastService } from './toast';
import { MenuBarRequest, PlayhouseEntry, wailsApi } from './wails-api';

const room = (status: string, name = 'demo', playhouse = 'ph') =>
  listingToRoom({ Name: name, Status: status }, playhouse);

describe('describeMenuBarRooms', () => {
  it('lists the loaded rooms of the current playhouse by name, with their card status', () => {
    const rooms = [
      room('Stopped', 'web'),
      room('Ready', 'api'),
      room('Ready', 'elsewhere', 'other'),
      { ...room('Ready', 'odd'), status: 'unknown' as const, rawStatus: 'Hibernating' },
    ];
    expect(
      describeMenuBarRooms('ph', 'ph', rooms, (name) => (name === 'web' ? 'Starting' : '')),
    ).toEqual({
      Playhouse: 'ph',
      Playhouses: [],
      PlayhousesLoaded: false,
      Loaded: true,
      SignedIn: false,
      Account: '',
      Context: '',
      Organisation: '',
      UsesTailscale: false,
      Rooms: [
        expect.objectContaining({
          Name: 'api',
          Status: 'ready',
          StatusLabel: 'Ready',
          PendingOperation: '',
        }),
        expect.objectContaining({
          Name: 'odd',
          Status: 'unknown',
          StatusLabel: 'Hibernating',
          PendingOperation: '',
        }),
        expect.objectContaining({
          Name: 'web',
          Status: 'stopped',
          StatusLabel: 'Stopped',
          PendingOperation: 'Starting',
        }),
      ],
    });
  });

  it('counts only reported owners matching the signed-in user', () => {
    const rooms = [
      { ...room('Failed', 'mine'), owner: 'me@example.test' },
      { ...room('Creating', 'other'), owner: 'other@example.test' },
      room('Failed', 'unknown'),
    ];
    const identity = { signedIn: true, account: 'me@example.test', context: '', organisation: '' };
    const mine = (account = identity.account, signedIn = true) =>
      describeMenuBarRooms('ph', 'ph', rooms, () => '', [], true, {
        ...identity,
        account,
        signedIn,
      }).Rooms.map((entry) => entry.Mine);
    expect(mine()).toEqual([true, false, false]);
    expect(mine('', true)).toEqual([false, false, false]);
    expect(mine(identity.account, false)).toEqual([false, false, false]);
  });

  it('sends sorted playhouse slugs and distinguishes an empty list from an unread list', () => {
    const slugs = ['zulu', 'alpha'];
    expect(describeMenuBarRooms('ph', null, [], () => '', slugs, true)).toMatchObject({
      Playhouses: ['alpha', 'zulu'],
      PlayhousesLoaded: true,
    });
    expect(slugs).toEqual(['zulu', 'alpha']);
    expect(describeMenuBarRooms('', null, [], () => '', [], true).PlayhousesLoaded).toBe(true);
  });

  it('fills the account, context and organisation, and nothing for a signed-out account', () => {
    const identity = {
      signedIn: true,
      account: ' a@b.nl ',
      context: 'prod',
      organisation: ' org ',
    };
    expect(describeMenuBarRooms('ph', null, [], () => '', [], true, identity)).toMatchObject({
      SignedIn: true,
      Account: 'a@b.nl',
      Context: 'prod',
      Organisation: 'org',
    });
    expect(
      describeMenuBarRooms('ph', null, [], () => '', [], true, { ...identity, signedIn: false }),
    ).toMatchObject({ SignedIn: false, Account: '' });
  });

  it('says the playhouse uses Tailscale only for a loaded room with a .ts.net host', () => {
    const tailnet = listingToRoom({ Name: 'a', SSHHost: 'a.example.ts.net' }, 'ph');
    expect(describeMenuBarRooms('ph', 'ph', [tailnet], () => '').UsesTailscale).toBe(true);
    expect(describeMenuBarRooms('ph', null, [tailnet], () => '').UsesTailscale).toBe(false);
    expect(describeMenuBarRooms('ph', 'ph', [room('Ready')], () => '').UsesTailscale).toBe(false);
  });

  it('fills the SSH command the room card copies', () => {
    expect(
      describeMenuBarRooms('ph', 'ph', [room('Ready', 'api')], () => '').Rooms[0].SSHCommand,
    ).toBe('ssh playroom-api');
  });

  it.each([
    ['  \t', '', 'Not reported'],
    [' tunnel ', 'tunnel', 'Port-forward tunnel'],
    [' api.tail1234.ts.net ', 'api.tail1234.ts.net', 'Tailscale'],
  ])('trims the host %j before sending it to the native menu', (host, expectedHost, connection) => {
    const entry = { ...room('Ready'), host };
    expect(describeMenuBarRooms('ph', 'ph', [entry], () => '').Rooms[0]).toMatchObject({
      Host: expectedHost,
      ConnectionLabel: connection,
    });
    expect(entry.host).toBe(host);
  });

  it('fills the host, connection, age and port links the room details show', () => {
    const tailnet = listingToRoom(
      {
        Name: 'api',
        Status: 'Ready',
        SSHHost: 'api.tail1234.ts.net',
        CreatedAt: new Date(Date.now() - 185 * 60000).toISOString(),
        Ports: [
          { Port: 8080, TargetPort: 80 },
          { Port: 5432, TargetPort: 5432 },
        ],
      },
      'ph',
    );
    expect(describeMenuBarRooms('ph', 'ph', [tailnet], () => '').Rooms[0]).toEqual({
      Name: 'api',
      Mine: false,
      Status: 'ready',
      StatusLabel: 'Ready',
      PendingOperation: '',
      Host: 'api.tail1234.ts.net',
      ConnectionLabel: 'Tailscale',
      AgeLabel: '3h',
      PortsReported: true,
      SSHCommand: 'ssh playroom-api',
      PortForwards: [
        { Port: 8080, TargetPort: 80, URL: 'http://api.tail1234.ts.net:8080' },
        { Port: 5432, TargetPort: 5432, URL: 'http://api.tail1234.ts.net:5432' },
      ],
    });
  });

  it('gives no port links off the tailnet, and keeps unreported facts unreported', () => {
    const nodePort = listingToRoom(
      {
        Name: 'web',
        Status: 'Ready',
        SSHHost: '10.0.0.5:30022',
        Ports: [{ Port: 3000, TargetPort: 3000 }],
      },
      'ph',
    );
    const tunnel = listingToRoom(
      { Name: 'tun', Status: 'Ready', SSHHost: 'tunnel', Ports: [] },
      'ph',
    );
    const bare = listingToRoom({ Name: 'zzz', Status: 'Creating' }, 'ph');
    const [tun, web, zzz] = describeMenuBarRooms(
      'ph',
      'ph',
      [nodePort, tunnel, bare],
      () => '',
    ).Rooms;
    expect(web).toMatchObject({
      ConnectionLabel: 'NodePort',
      PortsReported: true,
      PortForwards: [{ Port: 3000, TargetPort: 3000, URL: '' }],
    });
    expect(tun).toMatchObject({
      Host: 'tunnel',
      ConnectionLabel: 'Port-forward tunnel',
      PortsReported: true,
      PortForwards: [],
    });
    expect(zzz).toMatchObject({
      Host: '',
      ConnectionLabel: 'Not reported',
      AgeLabel: '',
      PortsReported: false,
      PortForwards: [],
    });
  });

  it('claims no rooms until a list for the current playhouse has loaded', () => {
    const rooms = [room('Ready')];
    expect(describeMenuBarRooms('ph', null, rooms, () => '')).toEqual({
      Playhouse: 'ph',
      Playhouses: [],
      PlayhousesLoaded: false,
      Loaded: false,
      SignedIn: false,
      Account: '',
      Context: '',
      Organisation: '',
      UsesTailscale: false,
      Rooms: [],
    });
    expect(describeMenuBarRooms('ph', 'other', rooms, () => '').Loaded).toBe(false);
    expect(describeMenuBarRooms('', '', rooms, () => '').Loaded).toBe(false);
  });
});

describe('MenuBarService', () => {
  let service: MenuBarService;
  let state: PlayroomStateService;
  let lifecycle: PlayroomLifecycleService;
  let connections: PlayroomConnectService;
  let notify: ToastService;
  let choose: (request: MenuBarRequest) => void;
  let closeChoice: (keepRunning: boolean) => void;

  const request = (action: MenuBarRequest['action'], name = 'demo'): MenuBarRequest => ({
    action,
    room: name,
    playhouse: 'ph',
  });

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(wailsApi, 'listPlayhouses').mockResolvedValue([]);
    vi.spyOn(wailsApi, 'setMenuBarRooms').mockResolvedValue();
    vi.spyOn(wailsApi, 'setKeepRunningInMenuBar').mockResolvedValue();
    vi.spyOn(wailsApi, 'showMainWindow').mockResolvedValue();
    vi.spyOn(wailsApi, 'onWindowCloseChoice').mockImplementation((handler) => {
      closeChoice = handler;
      return vi.fn();
    });
    vi.spyOn(wailsApi, 'onMenuBarAction').mockImplementation((handler) => {
      choose = handler;
      return vi.fn();
    });
    TestBed.configureTestingModule({ providers: [provideRouter([]), MessageService] });
    state = TestBed.inject(PlayroomStateService);
    state.selectPlayhouse('ph');
    lifecycle = TestBed.inject(PlayroomLifecycleService);
    connections = TestBed.inject(PlayroomConnectService);
    notify = TestBed.inject(ToastService);
    vi.spyOn(lifecycle, 'start').mockResolvedValue(true);
    vi.spyOn(lifecycle, 'stop').mockResolvedValue(true);
    vi.spyOn(connections, 'connect').mockResolvedValue('operation');
    vi.spyOn(connections, 'open').mockResolvedValue();
    vi.spyOn(notify, 'toast');
    vi.spyOn(notify, 'failure');
    const defaults = TestBed.inject(PlayroomDefaultsService);
    vi.spyOn(defaults, 'loadConfiguredDefaultsOnce').mockResolvedValue();
    vi.spyOn(defaults, 'configuredText').mockImplementation((key, fallback) =>
      key === 'user' ? 'root' : (fallback ?? ''),
    );
    vi.spyOn(defaults, 'configuredToggle').mockReturnValue(false);
    service = TestBed.inject(MenuBarService);
    state.setRooms([room('Ready', 'demo'), room('Stopped', 'idle')]);
    state.markRoomsLoaded('ph');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('keeps running in the menu bar off by default, and saves and sends a change', () => {
    expect(service.keepRunningInMenuBar()).toBe(false);
    expect(wailsApi.setKeepRunningInMenuBar).toHaveBeenCalledWith(false, false);
    service.setKeepRunningInMenuBar(true);
    expect(readCache().keepRunningInMenuBar).toBe(true);
    expect(wailsApi.setKeepRunningInMenuBar).toHaveBeenLastCalledWith(true, true);
  });

  it.each([true, false])('saves and acknowledges the native close answer %j', (keepRunning) => {
    closeChoice(keepRunning);
    expect(readCache()).toMatchObject({
      keepRunningInMenuBar: keepRunning,
      keepRunningInMenuBarChoiceMade: true,
    });
    expect(service.keepRunningInMenuBar()).toBe(keepRunning);
    expect(wailsApi.setKeepRunningInMenuBar).toHaveBeenLastCalledWith(keepRunning, true);
  });

  it('treats an explicit off in Settings as a choice', () => {
    service.setKeepRunningInMenuBar(false);
    expect(readCache().keepRunningInMenuBarChoiceMade).toBe(true);
    expect(wailsApi.setKeepRunningInMenuBar).toHaveBeenLastCalledWith(false, true);
  });

  it('does not acknowledge an answer when persistence fails', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('unavailable');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    closeChoice(true);
    expect(wailsApi.setKeepRunningInMenuBar).toHaveBeenCalledTimes(1);
    expect(readCache().keepRunningInMenuBarChoiceMade).toBe(false);
    expect(service.keepRunningInMenuBar()).toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  it('pushes the room list when it changes, and when the shown age changes, not on every tick', () => {
    TestBed.tick();
    expect(wailsApi.setMenuBarRooms).toHaveBeenCalledTimes(1);
    expect(vi.mocked(wailsApi.setMenuBarRooms).mock.calls[0][0].Rooms.map((r) => r.Name)).toEqual([
      'demo',
      'idle',
    ]);
    const created = new Date().toISOString();
    const withAge = (ageMin: number) =>
      state.setRooms(state.rooms().map((entry) => ({ ...entry, createdAt: created, ageMin })));
    withAge(120);
    TestBed.tick();
    expect(wailsApi.setMenuBarRooms).toHaveBeenCalledTimes(2);
    expect(vi.mocked(wailsApi.setMenuBarRooms).mock.lastCall?.[0].Rooms[0].AgeLabel).toBe('2h');
    withAge(121);
    TestBed.tick();
    expect(wailsApi.setMenuBarRooms).toHaveBeenCalledTimes(2);
    withAge(180);
    TestBed.tick();
    expect(wailsApi.setMenuBarRooms).toHaveBeenCalledTimes(3);
    state.setRooms([room('Ready', 'demo')]);
    TestBed.tick();
    expect(wailsApi.setMenuBarRooms).toHaveBeenCalledTimes(4);
    expect(vi.mocked(wailsApi.setMenuBarRooms).mock.lastCall?.[0].Rooms).toHaveLength(1);
  });

  it('pushes again when the account, context or organisation changes', async () => {
    TestBed.tick();
    const pushes = () => vi.mocked(wailsApi.setMenuBarRooms).mock.calls.length;
    const before = pushes();
    state.setLoggedIn(true);
    state.setUser('a@b.nl');
    TestBed.tick();
    expect(pushes()).toBe(before + 1);
    expect(vi.mocked(wailsApi.setMenuBarRooms).mock.lastCall?.[0]).toMatchObject({
      SignedIn: true,
      Account: 'a@b.nl',
    });
    vi.spyOn(wailsApi, 'getCurrentContext').mockResolvedValue('prod');
    vi.spyOn(wailsApi, 'getCurrentOrganisation').mockResolvedValue('avisi');
    await TestBed.inject(ScopeService).loadContextAndOrganisation();
    TestBed.tick();
    expect(pushes()).toBe(before + 2);
    expect(vi.mocked(wailsApi.setMenuBarRooms).mock.lastCall?.[0]).toMatchObject({
      Context: 'prod',
      Organisation: 'avisi',
    });
  });

  const playhouse = (Slug: string): PlayhouseEntry => ({
    Identity: Slug,
    Slug,
    Status: 'active',
    Region: 'eu',
    Version: '1',
    LayoutVersion: null,
    LayoutStatus: '',
    Organisation: '',
    Environment: '',
    Context: '',
    CloudAccount: '',
    HTTPProxySupport: 'unknown',
    IdleStopSupport: 'unknown',
  });

  it('reads playhouses at startup and again after a scope change, without polling on playhouse changes', async () => {
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([playhouse('zulu'), playhouse('alpha')]);
    TestBed.tick();
    expect(wailsApi.listPlayhouses).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    TestBed.tick();
    expect(vi.mocked(wailsApi.setMenuBarRooms).mock.lastCall?.[0]).toMatchObject({
      Playhouses: ['alpha', 'zulu'],
      PlayhousesLoaded: true,
    });
    const reads = vi.mocked(wailsApi.listPlayhouses).mock.calls.length;
    state.selectPlayhouse('other');
    TestBed.tick();
    expect(wailsApi.listPlayhouses).toHaveBeenCalledTimes(reads);
    state.noteScopeChange();
    TestBed.tick();
    expect(wailsApi.listPlayhouses).toHaveBeenCalledTimes(reads + 1);
  });

  it('switches through state and navigates to load rooms without showing the window', async () => {
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([playhouse('other')]);
    await TestBed.inject(ScopeService).loadPlayhousesForMenu();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await service.runMenuBarRequest({ action: 'switch-playhouse', playhouse: 'other' });
    expect(state.playhouse()).toBe('other');
    expect(readCache().lastPlayhouse).toBe('other');
    expect(state.rooms()).toEqual([]);
    expect(state.roomsLoadedFor()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/rooms']);
    expect(wailsApi.showMainWindow).not.toHaveBeenCalled();
  });

  it.each(['unknown', 'switching'])(
    'refuses a playhouse switch when %s and shows a warning',
    async (reason) => {
      const scope = TestBed.inject(ScopeService);
      vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([playhouse('other')]);
      await scope.loadPlayhousesForMenu();
      vi.spyOn(scope, 'switching').mockReturnValue(reason === 'switching');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await service.runMenuBarRequest({
        action: 'switch-playhouse',
        playhouse: reason === 'unknown' ? 'missing' : 'other',
      });
      expect(state.playhouse()).toBe('ph');
      expect(navigate).not.toHaveBeenCalled();
      expect(wailsApi.showMainWindow).toHaveBeenCalled();
      expect(notify.toast).toHaveBeenCalledWith(expect.stringContaining('Nothing ran'), 'warn');
    },
  );

  it('does nothing when the current playhouse is chosen again', async () => {
    vi.mocked(wailsApi.listPlayhouses).mockResolvedValue([playhouse('ph')]);
    await TestBed.inject(ScopeService).loadPlayhousesForMenu();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await service.runMenuBarRequest({ action: 'switch-playhouse', playhouse: 'ph' });
    expect(state.rooms()).toHaveLength(2);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('connects with the configured user and the last terminal, without the window', async () => {
    updateCache({ lastTerminal: 'ghostty' });
    choose(request('connect'));
    await vi.waitFor(() => expect(connections.connect).toHaveBeenCalled());
    expect(connections.connect).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'demo', playhouse: 'ph' }),
      'root',
      'ghostty',
      false,
      '',
      false,
      [],
    );
    expect(wailsApi.showMainWindow).not.toHaveBeenCalled();
  });

  it('opens in the last editor', async () => {
    updateCache({ lastEditor: 'cursor' });
    await service.runMenuBarRequest(request('open-in-editor'));
    expect(connections.open).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'demo' }),
      'cursor',
    );
  });

  it('starts and stops through the room lifecycle', async () => {
    await service.runMenuBarRequest(request('start', 'idle'));
    expect(lifecycle.start).toHaveBeenCalledWith(expect.objectContaining({ name: 'idle' }));
    await service.runMenuBarRequest(request('stop'));
    expect(lifecycle.stop).toHaveBeenCalledWith(expect.objectContaining({ name: 'demo' }));
  });

  it.each([
    ['ready', 'demo'],
    ['stopped', 'idle'],
  ])(
    'opens the Create similar drawer of a %s room, after showing the window',
    async (_status, name) => {
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await service.runMenuBarRequest(request('create-similar', name));
      expect(wailsApi.showMainWindow).toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/rooms', name], {
        queryParams: { 'create-similar': '1' },
      });
    },
  );

  it('does not open Create similar for a room that is gone or busy', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await service.runMenuBarRequest(request('create-similar', 'missing'));
    vi.spyOn(lifecycle, 'pendingOperation').mockReturnValue('Stopping');
    await service.runMenuBarRequest(request('create-similar'));
    expect(navigate).not.toHaveBeenCalled();
    expect(notify.toast).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a room that is gone', request('connect', 'missing')],
    ['a room in another playhouse', { ...request('connect'), playhouse: 'other' }],
    ['a status that no longer fits', request('start')],
  ])('runs nothing for %s and shows the window', async (_case, stale) => {
    await service.runMenuBarRequest(stale);
    expect(connections.connect).not.toHaveBeenCalled();
    expect(lifecycle.start).not.toHaveBeenCalled();
    expect(wailsApi.showMainWindow).toHaveBeenCalled();
    expect(notify.toast).toHaveBeenCalledWith(expect.stringContaining('Nothing ran'), 'warn');
  });

  it('runs nothing for a room with a task in progress', async () => {
    vi.spyOn(lifecycle, 'pendingOperation').mockReturnValue('Stopping');
    await service.runMenuBarRequest(request('stop'));
    expect(lifecycle.stop).not.toHaveBeenCalled();
  });

  it('shows the window with the failure when a connect fails', async () => {
    vi.mocked(connections.connect).mockRejectedValue(new Error('no route to host'));
    await service.runMenuBarRequest(request('connect'));
    expect(wailsApi.showMainWindow).toHaveBeenCalled();
    expect(notify.failure).toHaveBeenCalledWith(
      'Could not open "demo"',
      expect.any(Error),
      '',
      undefined,
    );
  });
});
