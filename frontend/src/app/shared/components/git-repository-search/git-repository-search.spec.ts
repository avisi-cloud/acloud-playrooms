import { TestBed } from '@angular/core/testing';
import { FavouriteGitRepositoriesService } from '../../../core/services/favourite-git-repositories';
import { wailsApi, type GitLabSearch } from '../../../core/services/wails-api';
import { readCache, updateCache } from '../../utils';
import { GitRepositorySearchComponent } from './git-repository-search';

const host = 'gitlab.example.com';
const cloneUrl = (path: string) => `https://${host}/${path}.git`;
const api = cloneUrl('team/api');
const web = cloneUrl('team/web');

function found(...paths: string[]): GitLabSearch {
  return {
    Available: true,
    Host: host,
    Message: '',
    Projects: paths.map((Path) => ({ Path, Description: 'Example', CloneURL: cloneUrl(Path) })),
  };
}

async function setup(search = vi.fn(async (_text: string) => found()), githubAvailable = false) {
  vi.spyOn(wailsApi, 'searchGitLabRepositories').mockImplementation(search);
  vi.spyOn(wailsApi, 'searchGitHubRepositories').mockResolvedValue({
    Available: githubAvailable,
    Host: githubAvailable ? 'github.com' : '',
    Message: githubAvailable ? '' : 'gh is not installed.',
    Repositories: [],
  });
  const fixture = TestBed.createComponent(GitRepositorySearchComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement;
  const field = root.querySelector<HTMLInputElement>('[role="combobox"]')!;
  field.focus();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(root.textContent).not.toContain('Checking repository sources…');
  });
  return { fixture, root, field, picker: fixture.componentInstance, search };
}

function press(field: HTMLElement, key: string): void {
  field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

describe('GitRepositorySearchComponent', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('starts on the remembered available source and remembers a tab change', async () => {
    updateCache({ lastGitRepositorySource: 'github' });
    const { picker, root, fixture } = await setup(undefined, true);
    expect(root.querySelector('[aria-selected="true"]')?.textContent?.trim()).toBe('GitHub');
    root.querySelector<HTMLButtonElement>('[role="tab"]')!.click();
    fixture.detectChanges();
    expect(picker.source()?.host).toBe(host);
    expect(readCache().lastGitRepositorySource).toBe('gitlab');
    expect(root.querySelector('[aria-selected="true"]')?.textContent?.trim()).toBe('GitLab');
  });

  it('only offers working sources and leaves URL entry available when neither works', async () => {
    const { root, field, picker, fixture } = await setup(
      vi.fn(async () => ({
        ...found(),
        Available: false,
        Message: 'glab is not logged in.',
      })),
    );
    expect(root.querySelector('[role="tablist"]')).toBeNull();
    expect(root.textContent).toContain('glab is not logged in.');
    expect(root.textContent).toContain('gh is not installed.');
    const picked = vi.fn();
    picker.picked.subscribe(picked);
    field.value = 'git@github.com:team/web.git';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    press(field, 'Enter');
    fixture.detectChanges();
    expect(picked).toHaveBeenCalledExactlyOnceWith(['git@github.com:team/web.git']);
    expect(field.value).toBe('');
    expect(field.getAttribute('aria-expanded')).toBe('false');
  });

  it('limits favourites and recent to five on the selected host, retaining already added rows', async () => {
    const favourites = TestBed.inject(FavouriteGitRepositoriesService);
    favourites.save([api, ...Array.from({ length: 5 }, (_, i) => cloneUrl(`team/favourite-${i}`))]);
    updateCache({
      recentGitRepositories: [
        api,
        'https://github.com/team/github.git',
        web,
        ...Array.from({ length: 5 }, (_, i) => cloneUrl(`team/recent-${i}`)),
      ],
    });
    const { fixture, picker, root } = await setup();
    fixture.componentRef.setInput('repositories', [api.replace(/\.git$/, '') + '@main']);
    fixture.detectChanges();
    const [favouriteRows, recentRows] = picker.sections().map(({ rows }) => rows);
    expect(favouriteRows).toHaveLength(5);
    expect(recentRows).toHaveLength(5);
    expect(favouriteRows[0]).toMatchObject({ cloneUrl: api, added: true });
    expect(recentRows[0].cloneUrl).toBe(web);
    expect(root.querySelector('[aria-disabled="true"]')?.textContent).toContain('Added');
  });

  it('reads recent repositories again each time the dropdown opens', async () => {
    updateCache({ recentGitRepositories: [web] });
    const { fixture, picker, field } = await setup();
    expect(picker.sections().at(-1)?.rows[0].cloneUrl).toBe(web);
    press(field, 'Escape');
    updateCache({ recentGitRepositories: [api, web] });
    field.click();
    fixture.detectChanges();
    expect(
      picker
        .sections()
        .at(-1)
        ?.rows.map((row) => row.cloneUrl),
    ).toEqual([api, web]);
  });

  it('debounces typing and ignores an older reply even before the next request starts', async () => {
    const replies = new Map<string, (value: GitLabSearch) => void>();
    const { picker, search } = await setup(
      vi.fn((text: string) =>
        text === ''
          ? Promise.resolve(found())
          : new Promise((resolve) => replies.set(text, resolve)),
      ),
    );
    vi.useFakeTimers();
    search.mockClear();
    picker.search('p');
    picker.search('pl');
    picker.search('pla');
    await vi.advanceTimersByTimeAsync(250);
    expect(search).toHaveBeenCalledExactlyOnceWith('pla');
    picker.search('plat');
    replies.get('pla')?.(found('team/old'));
    await vi.advanceTimersByTimeAsync(0);
    expect(picker.sections()).toEqual([]);
    await vi.advanceTimersByTimeAsync(250);
    replies.get('plat')?.(found('team/new'));
    await vi.advanceTimersByTimeAsync(0);
    expect(picker.sections()[0].rows[0].path).toBe('team/new');
  });

  it('moves through available rows, saves stars and keeps focus in the field after picking', async () => {
    const favourites = TestBed.inject(FavouriteGitRepositoriesService);
    favourites.save([api]);
    const search = vi.fn(async (text: string) => (text ? found('team/api', 'team/web') : found()));
    const { fixture, picker, field, root } = await setup(search);
    vi.useFakeTimers();
    fixture.componentRef.setInput('repositories', [api]);
    picker.search('team');
    await vi.advanceTimersByTimeAsync(250);
    fixture.detectChanges();
    expect(picker.sections().map(({ rows }) => rows.map((row) => row.path))).toEqual([
      ['team/api'],
      ['team/web'],
    ]);
    root.querySelector<HTMLButtonElement>('[aria-label="Add favourite team/web"]')!.click();
    expect(favourites.favouriteGitRepositories()).toEqual([web, api]);
    const picked = vi.fn();
    picker.picked.subscribe(picked);
    press(field, 'ArrowUp');
    fixture.detectChanges();
    const activeId = field.getAttribute('aria-activedescendant');
    expect(document.getElementById(activeId!)?.textContent).toContain('team/web');
    expect(root.querySelectorAll('.enter-hint')).toHaveLength(1);
    expect(document.getElementById(activeId!)?.querySelector('.enter-hint')).not.toBeNull();
    press(field, 'Enter');
    fixture.detectChanges();
    expect(picked).toHaveBeenCalledExactlyOnceWith([web]);
    expect(document.activeElement).toBe(field);
  });

  it('adds every non-empty pasted line, retaining refs and clearing the search', async () => {
    const { picker, field, fixture } = await setup();
    const picked = vi.fn();
    picker.picked.subscribe(picked);
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: { getData: () => `${api}@main\r\n\r\ngit@github.com:team/web.git\n` },
    });
    field.dispatchEvent(paste);
    fixture.detectChanges();
    expect(paste.defaultPrevented).toBe(true);
    expect(picked).toHaveBeenCalledExactlyOnceWith([api + '@main', 'git@github.com:team/web.git']);
    expect(field.getAttribute('aria-expanded')).toBe('false');
  });
});
