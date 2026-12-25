import { TestBed } from '@angular/core/testing';
import {
  Router,
  UrlTree,
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
} from '@angular/router';
import { CACHE_KEY } from '../../shared/utils/cache';
import { PlayroomStateService } from '../services/playroom-state';
import { wailsApi } from '../services/wails-api';
import { playhouseGuard } from './playhouse-guard';

describe('playhouseGuard', () => {
  let read: ReturnType<typeof vi.spyOn>;
  let write: ReturnType<typeof vi.spyOn>;

  const run = () =>
    TestBed.runInInjectionContext(() =>
      playhouseGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );

  beforeEach(() => {
    localStorage.removeItem(CACHE_KEY);
    read = vi.spyOn(wailsApi, 'getCachedPlayhouse').mockResolvedValue('terminal-playhouse');
    write = vi.spyOn(wailsApi, 'usePlayhouse').mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(CACHE_KEY);
  });

  it('opens on the playhouse chosen in the terminal, and never writes it back', async () => {
    expect(await run()).toBe(true);
    expect(TestBed.inject(PlayroomStateService).playhouse()).toBe('terminal-playhouse');
    expect(write).not.toHaveBeenCalled();
  });

  it('does not read again or navigate after the first visit: a pick and its re-read cannot loop', async () => {
    const state = TestBed.inject(PlayroomStateService);
    await run();
    state.selectPlayhouse('picked-playhouse');
    expect(await run()).toBe(true);
    expect(state.playhouse()).toBe('picked-playhouse');
    expect(read).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();
  });

  it('sends the user to the playhouse screen when acloud has none and none was chosen', async () => {
    read.mockResolvedValue('');
    const result = await run();
    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/playhouse');
  });

  it('sends the user to the playhouse screen when acloud cannot be read', async () => {
    read.mockRejectedValue(new Error('acloud is not installed'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await run()).toBeInstanceOf(UrlTree);
  });
});
