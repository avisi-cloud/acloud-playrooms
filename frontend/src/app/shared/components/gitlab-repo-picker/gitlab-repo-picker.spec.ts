import { TestBed } from '@angular/core/testing';
import { wailsApi, type GitHubSearch, type GitLabSearch } from '../../../core/services/wails-api';
import { FavouriteGitRepositoriesService } from '../../../core/services/favourite-git-repositories';
import { readCache } from '../../utils';
import { GitLabRepoPickerComponent } from './gitlab-repo-picker';

const api = 'https://gitlab.example.com/platform/api.git';
const web = 'https://gitlab.example.com/platform/web.git';

function found(...paths: string[]): GitLabSearch {
  return {
    Available: true,
    Host: 'gitlab.example.com',
    Message: '',
    Projects: paths.map((path) => ({
      Path: path,
      Description: '',
      CloneURL: `https://gitlab.example.com/${path}.git`,
    })),
  };
}

const noGitHub = {
  Available: false,
  Host: '',
  Message: 'gh is not installed.',
  Repositories: [],
};

async function setup(
  search: (text: string) => Promise<GitLabSearch>,
  github: GitHubSearch = noGitHub,
) {
  vi.spyOn(wailsApi, 'searchGitLabRepositories').mockImplementation(search);
  vi.spyOn(wailsApi, 'searchGitHubRepositories').mockResolvedValue(github);
  const fixture = TestBed.createComponent(GitLabRepoPickerComponent);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('GitLabRepoPickerComponent', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('shows the button only when glab can search', async () => {
    const fixture = await setup(async () => found());
    expect(fixture.nativeElement.textContent).toContain('Search GitLab');
    expect(fixture.nativeElement.querySelector('.picker-unavailable')).toBeNull();
  });

  it('offers a GitLab / GitHub switch only for working sources and remembers the choice', async () => {
    const github: GitHubSearch = {
      Available: true,
      Host: 'github.com',
      Message: '',
      Repositories: [
        { Path: 'acme/tool', Description: '', CloneURL: 'https://github.com/acme/tool.git' },
      ],
    };
    const fixture = await setup(async () => found('platform/api'), github);
    expect(fixture.nativeElement.textContent).toContain('Search repositories');
    const picker = fixture.componentInstance;
    expect(picker.availableSources().map((entry) => entry.id)).toEqual(['gitlab', 'github']);
    picker.switchSource(picker.availableSources()[1]);
    await vi.waitFor(() => expect(picker.host()).toBe('github.com'));
    expect(readCache().lastGitRepositorySource).toBe('github');
    expect(picker.source().label).toBe('GitHub');
    const next = TestBed.createComponent(GitLabRepoPickerComponent);
    expect(next.componentInstance.source().id).toBe('github');
  });

  it('shows no switch when only one source works', async () => {
    const fixture = await setup(async () => found());
    expect(fixture.componentInstance.availableSources().length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Search GitLab');
  });

  it.each([
    'glab is not installed. Install it with `brew install glab` and run `glab auth login`.',
    'glab is not logged in. Run `glab auth login` in a terminal.',
  ])('replaces the button with the fix when glab is unavailable: %s', async (message) => {
    const fixture = await setup(async () => ({
      Available: false,
      Host: '',
      Message: message,
      Projects: [],
    }));
    expect(fixture.nativeElement.querySelector('p-button')).toBeNull();
    expect(fixture.nativeElement.querySelector('.picker-unavailable').textContent).toContain(
      message,
    );
  });

  it('debounces typing into one search and drops a stale reply', async () => {
    const replies = new Map<string, (value: GitLabSearch) => void>();
    const search = vi.fn((text: string) =>
      text === ''
        ? Promise.resolve(found())
        : new Promise<GitLabSearch>((resolve) => replies.set(text, resolve)),
    );
    const fixture = await setup(search);
    vi.useFakeTimers();
    const picker = fixture.componentInstance;
    search.mockClear();

    picker.search('p');
    picker.search('pl');
    picker.search('pla');
    await vi.advanceTimersByTimeAsync(250);
    expect(search).toHaveBeenCalledExactlyOnceWith('pla');

    picker.search('plat');
    await vi.advanceTimersByTimeAsync(250);
    expect(search).toHaveBeenCalledTimes(2);
    replies.get('plat')?.(found('platform/new'));
    replies.get('pla')?.(found('platform/old'));
    await vi.advanceTimersByTimeAsync(0);
    expect(picker.rows().map((row) => row.path)).toEqual(['platform/new']);
  });

  it('lists favourites matching the text before the hits, and saves a star', async () => {
    const favourites = TestBed.inject(FavouriteGitRepositoriesService);
    favourites.save([web]);
    const fixture = await setup(async () => found('platform/api', 'platform/web'));
    const picker = fixture.componentInstance;
    picker.query.set('platform');
    await picker['runSearch']('platform');
    expect(picker.rows().map((row) => [row.path, row.favourite])).toEqual([
      ['platform/web', true],
      ['platform/api', false],
    ]);

    picker.toggleFavourite(picker.rows()[1]);
    expect(favourites.favouriteGitRepositories()).toEqual([api, web]);
    picker.query.set('api');
    expect(picker.rows().map((row) => row.path)).toEqual(['platform/api', 'platform/web']);
  });

  it('reacts to saved favourites and keeps the host filter', async () => {
    const fixture = await setup(async () => found());
    const favourites = TestBed.inject(FavouriteGitRepositoriesService);
    favourites.save([web, 'https://github.com/acme/tool.git']);
    expect(fixture.componentInstance.rows().map((row) => row.cloneUrl)).toEqual([web]);
    favourites.remove(web);
    expect(fixture.componentInstance.rows()).toEqual([]);
  });

  it('moves with the arrow keys and picks with Enter', async () => {
    const fixture = await setup(async () => found('platform/api', 'platform/web'));
    const picker = fixture.componentInstance;
    await picker['runSearch']('platform');
    const picked = vi.fn();
    picker.picked.subscribe(picked);
    picker.visible.set(true);
    const key = (name: string) => {
      const event = new KeyboardEvent('keydown', { key: name, cancelable: true });
      picker.keydown(event);
      return event;
    };

    key('Enter');
    expect(picked).not.toHaveBeenCalled();
    expect(key('ArrowDown').defaultPrevented).toBe(true);
    key('ArrowDown');
    expect(picker.activeIndex()).toBe(1);
    key('ArrowDown');
    expect(picker.activeIndex()).toBe(0);
    key('ArrowUp');
    expect(picker.activeIndex()).toBe(1);
    key('Enter');
    expect(picked).toHaveBeenCalledExactlyOnceWith(web);
    expect(picker.visible()).toBe(false);
  });

  it('shows a failed search as a message', async () => {
    const fixture = await setup(async () => ({ ...found(), Message: 'GitLab search failed: 401' }));
    const picker = fixture.componentInstance;
    await picker['runSearch']('x');
    expect(picker.message()).toBe('GitLab search failed: 401');
  });
});
