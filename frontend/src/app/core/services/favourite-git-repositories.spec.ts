import {
  FavouriteGitRepositoriesService,
  FAVOURITE_GIT_REPOSITORIES_SETTINGS_KEY,
} from './favourite-git-repositories';
import { CACHE_KEY, updateCache } from '../../shared/utils/cache';

const api = 'https://gitlab.example.com/platform/api.git';
const web = 'https://github.com/org/web.git';

describe('FavouriteGitRepositoriesService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('migrates once, cleans credentials and refs, removes duplicates and retains other cache preferences', () => {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        lastTheme: 'light',
        favouriteGitRepositories: [
          api,
          api,
          web + '@main',
          'https://token@github.com/org/web.git',
          'ssh://host/repo',
          null,
        ],
      }),
    );
    const service = new FavouriteGitRepositoriesService();
    expect(service.favouriteGitRepositories()).toEqual([api, web]);
    expect(JSON.parse(localStorage.getItem(CACHE_KEY)!)).toEqual({ lastTheme: 'light' });
    service.remove(api);
    updateCache({ lastTheme: 'dark' });
    expect(new FavouriteGitRepositoriesService().favouriteGitRepositories()).toEqual([web]);
  });

  it('does not resurrect legacy favourites after saving an empty list', () => {
    new FavouriteGitRepositoriesService().save([]);
    localStorage.setItem(CACHE_KEY, JSON.stringify({ favouriteGitRepositories: [api] }));
    const read = vi.spyOn(Storage.prototype, 'getItem');
    expect(new FavouriteGitRepositoriesService().favouriteGitRepositories()).toEqual([]);
    expect(read.mock.calls).toEqual([[FAVOURITE_GIT_REPOSITORIES_SETTINGS_KEY]]);
  });

  it('keeps the legacy copy if migration cannot be saved', () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ favouriteGitRepositories: [api] }));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage full');
    });
    expect(() => new FavouriteGitRepositoriesService()).toThrow('Storage full');
    expect(JSON.parse(localStorage.getItem(CACHE_KEY)!).favouriteGitRepositories).toEqual([api]);
  });

  it('can start with an unreadable legacy cache', () => {
    localStorage.setItem(CACHE_KEY, 'not json');
    expect(new FavouriteGitRepositoriesService().favouriteGitRepositories()).toEqual([]);
  });

  it('can start with unreadable stored favourites', () => {
    localStorage.setItem(FAVOURITE_GIT_REPOSITORIES_SETTINGS_KEY, 'not json');
    expect(new FavouriteGitRepositoriesService().favouriteGitRepositories()).toEqual([]);
  });

  it('rejects unsafe imported favourites without changing persisted settings', () => {
    const service = new FavouriteGitRepositoriesService();
    service.save([api]);
    expect(() => service.save(['https://user:token@github.com/org/web.git'])).toThrow();
    expect(
      JSON.parse(localStorage.getItem(FAVOURITE_GIT_REPOSITORIES_SETTINGS_KEY)!)
        .favouriteGitRepositories,
    ).toEqual([api]);
    expect(service.favouriteGitRepositories()).toEqual([api]);
  });
});
