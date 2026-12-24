import { TestBed } from '@angular/core/testing';
import { listingToRoom, readCache, updateCache } from '../../shared/utils';
import { CliConsoleService } from './cli-console';
import { PlayroomConnectService } from './playroom-connect';
import { PlayroomStateService } from './playroom-state';
import { wailsApi } from './wails-api';

describe('PlayroomConnectService', () => {
  const room = listingToRoom({ Name: 'demo', Status: 'Ready' }, 'ph');

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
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
});
