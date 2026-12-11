import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import {
  dummyClusterDetails,
  dummyPlayhouses,
  dummyRoomsForPreview,
} from '../../../../core/dummy/fixtures';
import { PlayroomStateService } from '../../../../core/services/playroom-state';
import { wailsApi } from '../../../../core/services/wails-api';
import { PlayhouseFactsService } from './playhouse-facts';

describe('PlayhouseFactsService', () => {
  const [running, provisioning] = dummyPlayhouses['development/platform'];
  const rooms = dummyRoomsForPreview(null)['development/platform/playhouse-platform-shared'];
  const current = () => true;
  let facts: PlayhouseFactsService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [MessageService] });
    facts = TestBed.inject(PlayhouseFactsService);
    vi.spyOn(wailsApi, 'getPlayhouseCluster').mockImplementation(async (identity) =>
      dummyClusterDetails(identity === running.Identity ? running : provisioning),
    );
    vi.spyOn(wailsApi, 'listClusterVersions').mockResolvedValue([{ version: 'v1.35.0' }]);
    vi.spyOn(wailsApi, 'listPlayrooms').mockImplementation(async ({ Playhouse }) =>
      Playhouse === provisioning.Slug ? rooms : [],
    );
  });

  afterEach(() => vi.restoreAllMocks());

  it('shares reads across views and uses one cluster response for facts and delete protection', async () => {
    const playhouses = [running, provisioning];
    expect(facts.status(provisioning)?.label).toBe('Starting');
    expect(facts.playroomCount(provisioning)).toBeUndefined();

    await Promise.all([
      facts.loadPlayhouseFacts(playhouses, current),
      facts.loadPlayhouseFacts(playhouses, current),
    ]);
    await facts.loadPlayhouseFacts(playhouses, current);

    expect(facts.status(provisioning)?.label).toBe('Provisioning');
    expect(facts.type(provisioning)).toBe('development');
    expect(facts.version(provisioning)).toBe('v1.34.1');
    expect(facts.upgrade(provisioning)).toMatchObject({ state: 'available', version: 'v1.35.0' });
    expect(facts.playroomCount(provisioning)).toBe(1);
    expect(facts.playroomCount(running)).toBe(0);
    expect(facts.isDeleteProtected(running)).toBe(true);
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(2);
    expect(wailsApi.listClusterVersions).toHaveBeenCalledTimes(1);
    expect(wailsApi.listPlayrooms).toHaveBeenCalledTimes(2);
    expect(wailsApi.listPlayrooms).toHaveBeenCalledWith({ Playhouse: provisioning.Slug });
  });

  it('keeps reported list facts and omits unavailable facts when reads fail', async () => {
    vi.mocked(wailsApi.getPlayhouseCluster).mockRejectedValue(new Error('Unavailable cluster'));
    vi.mocked(wailsApi.listClusterVersions).mockRejectedValue(new Error('Unavailable versions'));
    vi.mocked(wailsApi.listPlayrooms).mockRejectedValue(new Error('Unavailable playrooms'));
    const unreported = { ...provisioning, Status: '', Version: '' };

    await facts.loadPlayhouseFacts([running, unreported], current);

    expect(facts.status(running)?.label).toBe('Running');
    expect(facts.version(running)).toBe(running.Version);
    expect(facts.status(unreported)).toBeUndefined();
    expect(facts.version(unreported)).toBe('');
    expect(facts.type(unreported)).toBeUndefined();
    expect(facts.upgrade(unreported).state).toBe('unknown');
    expect(facts.playroomCount(unreported)).toBeUndefined();
  });

  it('re-reads expired or manually refreshed facts', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(100_000);
    await facts.loadPlayhouseFacts([running], current);
    now.mockReturnValue(101_000);
    await facts.loadPlayhouseFacts([running], current, true);
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(2);
    now.mockReturnValue(116_001);
    await facts.loadPlayhouseFacts([running], current);
    expect(wailsApi.getPlayhouseCluster).toHaveBeenCalledTimes(3);
    expect(wailsApi.listPlayrooms).toHaveBeenCalledTimes(3);
  });

  it('ignores old results and stops counting playrooms after a scope switch', async () => {
    let resolvePlayrooms!: (playrooms: typeof rooms) => void;
    const pending = new Promise<typeof rooms>((resolve) => {
      resolvePlayrooms = resolve;
    });
    vi.mocked(wailsApi.listPlayrooms).mockReturnValueOnce(pending);
    const previousScope = facts.loadPlayhouseFacts([running, provisioning], current);
    await Promise.resolve();
    TestBed.inject(PlayroomStateService).noteScopeChange();
    resolvePlayrooms(rooms);
    await previousScope;

    expect(facts.type(running)).toBeUndefined();
    expect(facts.playroomCount(running)).toBeUndefined();
    expect(wailsApi.listPlayrooms).toHaveBeenCalledTimes(1);
    await facts.loadPlayhouseFacts([running], current);
    expect(facts.playroomCount(running)).toBe(0);
    expect(wailsApi.listPlayrooms).toHaveBeenCalledTimes(2);
  });
});
