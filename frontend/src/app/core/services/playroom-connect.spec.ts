import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import {
  listingToRoom,
  readCache,
  rememberConnectChoices,
  rememberForwards,
  updateCache,
} from '../../shared/utils';
import { PlayroomDefaultsService } from './playroom-defaults';
import { PlayroomLifecycleService } from './playroom-lifecycle';
import { ToastService } from './toast';
import { CliConsoleService } from './cli-console';
import { PlayroomConnectService } from './playroom-connect';
import { PlayroomStateService } from './playroom-state';
import { wailsApi } from './wails-api';

describe('PlayroomConnectService', () => {
  const room = listingToRoom({ Name: 'demo', Status: 'Ready' }, 'ph');

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [MessageService] });
    updateCache({
      lastPlayroom: 'previous-room',
      lastPlayhouse: 'previous-playhouse',
      lastTerminal: 'terminal',
      lastEditor: 'vscode',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('passes every connect option to the handoff and preview, caching only after success', async () => {
    const service = TestBed.inject(PlayroomConnectService);
    const console = TestBed.inject(CliConsoleService);
    const state = TestBed.inject(PlayroomStateService);
    const scope = {
      name: room.name,
      playhouse: room.playhouse,
      scopeRevision: state.scopeRevision(),
    };
    const associate = vi.spyOn(console, 'associatePlayroom');
    let resolveHandoff = () => {};
    const handoff = new Promise<void>((resolve) => {
      resolveHandoff = resolve;
    });
    const connect = vi.spyOn(wailsApi, 'connectPlayroom').mockReturnValue(handoff);
    const command = [
      'acloud',
      'playroom',
      'connect',
      'demo',
      '--user',
      'developer',
      '--via',
      'tailscale',
    ];
    const preview = vi.spyOn(wailsApi, 'previewConnectPlayroom').mockResolvedValue(command);
    const cache = readCache();

    const pending = service.connect(room, 'developer', 'ghostty', true, 'tailscale', true);

    expect(connect).toHaveBeenCalledExactlyOnceWith({
      Name: 'demo',
      Playhouse: 'ph',
      User: 'developer',
      Terminal: 'ghostty',
      ForwardAgent: true,
      Via: 'tailscale',
      ForceInstall: true,
      Forwards: [],
    });
    expect(preview).not.toHaveBeenCalled();
    expect(readCache()).toEqual(cache);
    expect(console.entries()).toEqual([]);
    expect(associate).not.toHaveBeenCalled();
    state.noteScopeChange();
    resolveHandoff();
    const operationId = await pending;

    expect(preview).toHaveBeenCalledExactlyOnceWith(connect.mock.calls[0][0]);
    expect(readCache()).toEqual({
      ...cache,
      lastPlayroom: 'demo',
      lastPlayhouse: 'ph',
      lastTerminal: 'ghostty',
    });
    expect(console.entries()).toEqual([
      expect.objectContaining({
        operationId,
        command: command.join(' '),
        status: 'Handed off',
        output: [expect.objectContaining({ text: 'Handed to ghostty.' })],
      }),
    ]);
    expect(associate).toHaveBeenCalledExactlyOnceWith(operationId, scope);
  });

  it('hands the port forwards to the connect and its preview', async () => {
    const connect = vi.spyOn(wailsApi, 'connectPlayroom').mockResolvedValue();
    const preview = vi.spyOn(wailsApi, 'previewConnectPlayroom').mockResolvedValue(['reported']);
    const forwards = [{ LocalPort: 8080, RemotePort: 3000 }];

    await TestBed.inject(PlayroomConnectService).connect(
      room,
      'developer',
      'ghostty',
      false,
      '',
      false,
      forwards,
    );

    expect(connect.mock.calls[0][0]).toMatchObject({ Forwards: forwards });
    expect(preview.mock.calls[0][0]).toMatchObject({ Forwards: forwards });
  });

  it('preserves default connect options and the unnamed terminal destination', async () => {
    vi.spyOn(wailsApi, 'connectPlayroom').mockResolvedValue();
    const preview = vi
      .spyOn(wailsApi, 'previewConnectPlayroom')
      .mockResolvedValue(['reported-command']);
    const console = TestBed.inject(CliConsoleService);

    await TestBed.inject(PlayroomConnectService).connect(room, '', '', false);

    expect(preview).toHaveBeenCalledExactlyOnceWith({
      Name: 'demo',
      Playhouse: 'ph',
      User: '',
      Terminal: '',
      ForwardAgent: false,
      Via: '',
      ForceInstall: false,
      Forwards: [],
    });
    expect(console.entries()[0].output[0].text).toBe('Handed to your terminal.');
  });

  it('rethrows a failed handoff without changing the cache or recording activity', async () => {
    const error = new Error('Terminal unavailable');
    vi.spyOn(wailsApi, 'connectPlayroom').mockRejectedValue(error);
    const preview = vi.spyOn(wailsApi, 'previewConnectPlayroom');
    const console = TestBed.inject(CliConsoleService);
    const record = vi.spyOn(console, 'recordHandoff');
    const associate = vi.spyOn(console, 'associatePlayroom');
    const cache = readCache();

    await expect(
      TestBed.inject(PlayroomConnectService).connect(room, 'developer', 'ghostty', true),
    ).rejects.toBe(error);

    expect(readCache()).toEqual(cache);
    expect(preview).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(associate).not.toHaveBeenCalled();
    expect(console.entries()).toEqual([]);
  });

  it('records an unavailable command without failing a successful connection when preview fails', async () => {
    vi.spyOn(wailsApi, 'connectPlayroom').mockResolvedValue();
    vi.spyOn(wailsApi, 'previewConnectPlayroom').mockRejectedValue(
      new Error('Preview unavailable'),
    );
    const console = TestBed.inject(CliConsoleService);
    const associate = vi.spyOn(console, 'associatePlayroom');

    const operationId = await TestBed.inject(PlayroomConnectService).connect(
      room,
      'developer',
      'iterm',
      true,
    );

    expect(console.entries()).toEqual([
      expect.objectContaining({
        operationId,
        command: 'Command not reported',
        status: 'Handed off',
      }),
    ]);
    expect(console.logText()).toContain('$ Command not reported');
    expect(console.logText()).not.toContain('acloud playroom connect');
    expect(associate).toHaveBeenCalledWith(operationId, {
      name: 'demo',
      playhouse: 'ph',
      scopeRevision: TestBed.inject(PlayroomStateService).scopeRevision(),
    });
    expect(readCache()).toMatchObject({
      lastPlayroom: 'demo',
      lastPlayhouse: 'ph',
      lastTerminal: 'iterm',
    });
  });

  it('associates the editor operation with the room and caches the editor only after success', async () => {
    const console = TestBed.inject(CliConsoleService);
    const run = vi.spyOn(console, 'run');
    const associate = vi.spyOn(console, 'associatePlayroom');
    let resolveCommand = () => {};
    const command = new Promise<void>((resolve) => {
      resolveCommand = resolve;
    });
    const open = vi.spyOn(wailsApi, 'openPlayroomInEditor').mockReturnValue(command);
    const cache = readCache();

    const pending = TestBed.inject(PlayroomConnectService).open(room, 'cursor', 'nodeport');

    expect(run).toHaveBeenCalledExactlyOnceWith('Opening "demo" in cursor', expect.any(Function));
    expect(open).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
      Name: 'demo',
      Playhouse: 'ph',
      Editor: 'cursor',
      Via: 'nodeport',
    });
    const operationId = open.mock.calls[0][0];
    expect(operationId).not.toBe('');
    expect(associate).toHaveBeenCalledExactlyOnceWith(operationId, {
      name: 'demo',
      playhouse: 'ph',
      scopeRevision: TestBed.inject(PlayroomStateService).scopeRevision(),
    });
    expect(readCache()).toEqual(cache);
    resolveCommand();
    await pending;

    expect(readCache()).toEqual({
      ...cache,
      lastPlayroom: 'demo',
      lastPlayhouse: 'ph',
      lastEditor: 'cursor',
    });
  });

  it('rethrows an editor failure without changing the cache and retains its room association', async () => {
    const error = new Error('Editor unavailable');
    const open = vi.spyOn(wailsApi, 'openPlayroomInEditor').mockRejectedValue(error);
    const console = TestBed.inject(CliConsoleService);
    const cache = readCache();

    await expect(TestBed.inject(PlayroomConnectService).open(room, 'cursor')).rejects.toBe(error);

    const operationId = open.mock.calls[0][0];
    expect(open).toHaveBeenCalledExactlyOnceWith(operationId, {
      Name: 'demo',
      Playhouse: 'ph',
      Editor: 'cursor',
      Via: '',
    });
    expect(readCache()).toEqual(cache);
    expect(
      console.latestPlayroomOperation({
        name: 'demo',
        playhouse: 'ph',
        scopeRevision: TestBed.inject(PlayroomStateService).scopeRevision(),
      }),
    ).toBe(operationId);
    expect(console.entries()[0].status).toBe('Failed');
  });

  describe('connectDirectly', () => {
    function direct() {
      vi.spyOn(wailsApi, 'connectPlayroom').mockResolvedValue();
      vi.spyOn(wailsApi, 'previewConnectPlayroom').mockResolvedValue(['connect']);
      const defaults = TestBed.inject(PlayroomDefaultsService);
      vi.spyOn(defaults, 'loadConfiguredDefaultsOnce').mockResolvedValue();
      vi.spyOn(defaults, 'configuredText').mockImplementation((key, fallback) =>
        key === 'user' ? 'root' : (fallback ?? ''),
      );
      vi.spyOn(defaults, 'configuredToggle').mockReturnValue(false);
      const notify = TestBed.inject(ToastService);
      vi.spyOn(notify, 'toast');
      vi.spyOn(notify, 'failure');
      TestBed.inject(PlayroomStateService).selectPlayhouse('ph');
      return { notify, service: TestBed.inject(PlayroomConnectService) };
    }

    it('connects without asking, with acloud defaults until choices are remembered', async () => {
      const { notify, service } = direct();
      updateCache({ lastTerminal: 'ghostty' });
      await service.connectDirectly(room);
      expect(wailsApi.connectPlayroom).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          Name: 'demo',
          User: 'root',
          Terminal: 'ghostty',
          ForwardAgent: false,
          Via: '',
          Forwards: [],
        }),
      );
      expect(notify.toast).toHaveBeenCalledWith(
        'Opened "demo" in ghostty',
        'ok',
        expect.any(String),
      );
    });

    it('falls back to the terminal the menu bar falls back to', async () => {
      const { service } = direct();
      updateCache({ lastTerminal: '' });
      await service.connectDirectly(room);
      expect(wailsApi.connectPlayroom).toHaveBeenCalledWith(
        expect.objectContaining({ Terminal: 'terminal' }),
      );
    });

    it('uses the remembered user, route and agent forwarding, and the ports of this session', async () => {
      const { service } = direct();
      rememberConnectChoices({ user: 'dev', via: 'nodeport', forwardAgent: true });
      rememberForwards(room, [{ LocalPort: 3000, RemotePort: 3000 }]);
      await service.connectDirectly(room);
      expect(wailsApi.connectPlayroom).toHaveBeenCalledWith(
        expect.objectContaining({
          User: 'dev',
          Via: 'nodeport',
          ForwardAgent: true,
          Forwards: [{ LocalPort: 3000, RemotePort: 3000 }],
        }),
      );
      rememberForwards(room, []);
    });

    it('shows a stopped room as starting while acloud starts it as part of the connect', async () => {
      const { notify, service } = direct();
      const stopped = listingToRoom({ Name: 'idle', Status: 'Stopped' }, 'ph');
      const patch = vi.spyOn(TestBed.inject(PlayroomLifecycleService), 'patch');
      const start = vi.spyOn(TestBed.inject(PlayroomLifecycleService), 'start');
      await service.connectDirectly(stopped);
      expect(patch).toHaveBeenCalledWith(
        'idle',
        { status: 'starting', host: '', rawStatus: '' },
        'ph',
      );
      expect(start).not.toHaveBeenCalled();
      expect(notify.toast).toHaveBeenCalledWith(
        'Starting "idle" and opening it in terminal',
        'busy',
        expect.any(String),
      );
    });

    it('does not mark a room as starting when the handoff failed', async () => {
      const { notify, service } = direct();
      vi.spyOn(wailsApi, 'connectPlayroom').mockRejectedValue(new Error('Terminal unavailable'));
      const patch = vi.spyOn(TestBed.inject(PlayroomLifecycleService), 'patch');
      const beforeFailureShown = vi.fn();
      await service.connectDirectly(listingToRoom({ Name: 'idle', Status: 'Stopped' }, 'ph'), {
        beforeFailureShown,
      });
      expect(patch).not.toHaveBeenCalled();
      expect(beforeFailureShown).toHaveBeenCalled();
      expect(notify.failure).toHaveBeenCalledWith(
        'Could not open "idle"',
        expect.any(Error),
        '',
        undefined,
      );
    });

    it('says nothing when the selection changed while it ran', async () => {
      const { notify, service } = direct();
      vi.spyOn(wailsApi, 'connectPlayroom').mockImplementation(async () => {
        TestBed.inject(PlayroomStateService).selectPlayhouse('other');
        throw new Error('late');
      });
      await service.connectDirectly(room);
      expect(notify.failure).not.toHaveBeenCalled();
    });
  });
});
