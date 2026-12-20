import { TestBed } from '@angular/core/testing';
import { CACHE_KEY } from '../../shared/utils/cache';
import { PlayroomStateService } from './playroom-state';
import { TerminalPlayhouseService } from './terminal-playhouse';
import { wailsApi } from './wails-api';

describe('TerminalPlayhouseService', () => {
  let service: TerminalPlayhouseService;
  let state: PlayroomStateService;
  let read: ReturnType<typeof vi.spyOn>;
  let write: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localStorage.removeItem(CACHE_KEY);
    read = vi.spyOn(wailsApi, 'getCachedPlayhouse').mockResolvedValue('terminal-playhouse');
    write = vi.spyOn(wailsApi, 'usePlayhouse').mockResolvedValue(undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    service = TestBed.inject(TerminalPlayhouseService);
    state = TestBed.inject(PlayroomStateService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(CACHE_KEY);
  });

  it('follows the terminal by default and remembers the choice on this device', () => {
    expect(service.followTerminal()).toBe(true);
    service.setFollowTerminal(false);
    expect(
      TestBed.runInInjectionContext(() => new TerminalPlayhouseService()).followTerminal(),
    ).toBe(false);
  });

  it('sets the terminal default when the user picks another playhouse', async () => {
    await service.choose('picked-playhouse');
    expect(state.playhouse()).toBe('picked-playhouse');
    expect(write).toHaveBeenCalledExactlyOnceWith('picked-playhouse');
  });

  it('leaves acloud alone when it already has that playhouse, as setting it clears the cached playroom', async () => {
    await service.choose('terminal-playhouse');
    expect(state.playhouse()).toBe('terminal-playhouse');
    expect(write).not.toHaveBeenCalled();
  });

  it('only selects, never writes, with the setting off', async () => {
    service.setFollowTerminal(false);
    await service.choose('picked-playhouse');
    expect(state.playhouse()).toBe('picked-playhouse');
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('keeps the pick and logs when acloud cannot be written', async () => {
    write.mockRejectedValue(new Error('config is read-only'));
    await service.choose('picked-playhouse');
    expect(state.playhouse()).toBe('picked-playhouse');
    expect(console.error).toHaveBeenCalled();
  });

  it('never writes an empty playhouse', async () => {
    await service.choose('');
    expect(write).not.toHaveBeenCalled();
  });

  it('opens on the terminal playhouse once, then leaves the choices alone', async () => {
    await service.openOnTerminalPlayhouse();
    expect(state.playhouse()).toBe('terminal-playhouse');
    state.selectPlayhouse('picked-playhouse');
    await service.openOnTerminalPlayhouse();
    expect(state.playhouse()).toBe('picked-playhouse');
    expect(read).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();
  });

  it('does not open on the terminal playhouse with the setting off', async () => {
    service.setFollowTerminal(false);
    state.selectPlayhouse('kept-playhouse');
    await service.openOnTerminalPlayhouse();
    expect(state.playhouse()).toBe('kept-playhouse');
    expect(read).not.toHaveBeenCalled();
  });

  it('keeps its own playhouse when acloud has none or cannot be read', async () => {
    state.selectPlayhouse('kept-playhouse');
    read.mockResolvedValue('');
    await service.openOnTerminalPlayhouse();
    expect(state.playhouse()).toBe('kept-playhouse');
  });
});
