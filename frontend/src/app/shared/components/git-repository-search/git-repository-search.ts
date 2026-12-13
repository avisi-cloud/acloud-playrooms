import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FavouriteGitRepositoriesService } from '../../../core/services/favourite-git-repositories';
import { wailsApi, type GitLabProject, type GitLabSearch } from '../../../core/services/wails-api';
import type { GitRepositorySource } from '../../models';
import {
  gitRepositoryHostAndPath,
  gitRepositorySelectionKey,
  readCache,
  updateCache,
} from '../../utils';

const SEARCH_DELAY_MS = 250;
const SUGGESTION_LIMIT = 5;

interface RepositorySource {
  id: GitRepositorySource;
  label: string;
  search: (text: string) => Promise<GitLabSearch>;
}

interface AvailableSource extends RepositorySource {
  host: string;
}

const SOURCES: RepositorySource[] = [
  { id: 'gitlab', label: 'GitLab', search: (text) => wailsApi.searchGitLabRepositories(text) },
  {
    id: 'github',
    label: 'GitHub',
    search: async (text) => {
      const result = await wailsApi.searchGitHubRepositories(text);
      return { ...result, Projects: result.Repositories ?? [] };
    },
  },
];

interface SearchRow {
  id: string;
  path: string;
  group: string;
  name: string;
  description: string;
  cloneUrl: string;
  favourite: boolean;
  added: boolean;
}

interface SearchSection {
  label: 'Favourites' | 'Recent' | 'Results';
  rows: SearchRow[];
}

function repositoriesOnHost(urls: string[], host: string): { cloneUrl: string; path: string }[] {
  return urls.flatMap((cloneUrl) => {
    const address = gitRepositoryHostAndPath(cloneUrl);
    return address?.host === host ? [{ cloneUrl, path: address.path }] : [];
  });
}

function looksLikeUrl(text: string): boolean {
  return text.includes('://') || text.trimStart().startsWith('git@');
}

let nextSearchId = 0;

@Component({
  selector: 'app-git-repository-search',
  templateUrl: './git-repository-search.html',
  styleUrl: './git-repository-search.css',
  host: {
    '(document:pointerdown)': 'closeFromOutside($event.target)',
    '(focusout)': 'closeFromOutside($event.relatedTarget)',
    '(keydown.escape)': 'closeFromEscape($event)',
  },
})
export class GitRepositorySearchComponent {
  readonly repositories = input<string[]>([]);
  readonly picked = output<string[]>();

  protected readonly id = `repository-search-${++nextSearchId}`;
  protected readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly dropdown = viewChild<ElementRef<HTMLElement>>('dropdown');
  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly favouriteSettings = inject(FavouriteGitRepositoriesService);
  private readonly favourites = this.favouriteSettings.favouriteGitRepositories;
  // Read again on every open: the drawer stays alive while a create adds recent repositories.
  private readonly recent = signal(readCache().recentGitRepositories);
  private readonly listedUrls = computed(
    () => new Set(this.repositories().map(gitRepositorySelectionKey)),
  );

  readonly availableSources = signal<AvailableSource[]>([]);
  readonly source = signal<AvailableSource | undefined>(undefined);
  protected readonly visible = signal(false);
  protected readonly query = signal('');
  protected readonly unavailableHint = signal('');
  protected readonly message = signal('');
  protected readonly loading = signal(false);
  private readonly results = signal<GitLabProject[]>([]);
  private readonly activeUrl = signal<string | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private latestRequest = 0;

  readonly sections = computed<SearchSection[]>(() => {
    const host = this.source()?.host;
    if (!host) return [];

    const needle = this.query().trim().toLowerCase();
    const results = new Map(this.results().map((project) => [project.CloneURL, project]));
    const matchingFavourites = repositoriesOnHost(this.favourites(), host).filter((row) =>
      row.path.toLowerCase().includes(needle),
    );
    const favourites = needle ? matchingFavourites : matchingFavourites.slice(0, SUGGESTION_LIMIT);
    const favouriteUrls = new Set(matchingFavourites.map((row) => row.cloneUrl));

    const sections: SearchSection[] = [
      {
        label: 'Favourites',
        rows: favourites.map(({ cloneUrl, path }) =>
          this.row(cloneUrl, path, results.get(cloneUrl)?.Description ?? '', true),
        ),
      },
    ];
    if (needle) {
      sections.push({
        label: 'Results',
        rows: [...results.values()]
          .filter((project) => !favouriteUrls.has(project.CloneURL))
          .map((project) => this.row(project.CloneURL, project.Path, project.Description, false)),
      });
    } else {
      sections.push({
        label: 'Recent',
        rows: repositoriesOnHost([...new Set(this.recent())], host)
          .filter((row) => !favouriteUrls.has(row.cloneUrl))
          .slice(0, SUGGESTION_LIMIT)
          .map(({ cloneUrl, path }) => this.row(cloneUrl, path, '', false)),
      });
    }
    return sections.filter((section) => section.rows.length);
  });

  private readonly rows = computed(() => this.sections().flatMap((section) => section.rows));
  private readonly activeRow = computed(() =>
    this.rows().find((row) => row.cloneUrl === this.activeUrl() && !row.added),
  );
  protected readonly activeId = computed(() => this.activeRow()?.id ?? null);

  constructor() {
    void this.checkAvailability();
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.timer);
      ++this.latestRequest;
    });
    afterRenderEffect(() => {
      this.dropdown()?.nativeElement.parentElement?.scrollIntoView?.({ block: 'nearest' });
    });
    afterRenderEffect(() => {
      const activeId = this.activeId();
      if (activeId && this.visible()) {
        this.hostElement.nativeElement.ownerDocument
          .getElementById(activeId)
          ?.scrollIntoView?.({ block: 'nearest' });
      }
    });
  }

  private row(cloneUrl: string, path: string, description: string, favourite: boolean): SearchRow {
    const separator = path.lastIndexOf('/') + 1;
    return {
      id: `${this.id}-option-${encodeURIComponent(cloneUrl)}`,
      cloneUrl,
      path,
      group: path.slice(0, separator),
      name: path.slice(separator),
      description,
      favourite,
      added: this.listedUrls().has(gitRepositorySelectionKey(cloneUrl)),
    };
  }

  private async checkAvailability(): Promise<void> {
    const remembered = readCache().lastGitRepositorySource;
    const checks = await Promise.all(
      SOURCES.map(async (entry) => {
        try {
          const result = await entry.search('');
          const source: AvailableSource | undefined = result.Available
            ? { ...entry, host: result.Host }
            : undefined;
          return { source, message: result.Message };
        } catch (error) {
          return {
            source: undefined,
            message: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );
    if (this.destroyRef.destroyed) return;
    const working = checks.flatMap(({ source }) => (source ? [source] : []));
    this.availableSources.set(working);
    const current = working.find((entry) => entry.id === remembered) ?? working[0];
    this.source.set(current);
    // The Wails bridge can reject a source check with an empty error message.
    if (!current)
      this.unavailableHint.set(
        checks
          .map(({ message }) => message)
          .filter(Boolean)
          .join(' ') || 'Repository search is unavailable.',
      );
    if (this.visible() && this.query().trim()) this.search(this.query());
  }

  switchSource(entry: AvailableSource): void {
    if (entry.id === this.source()?.id) return;
    this.source.set(entry);
    updateCache({ lastGitRepositorySource: entry.id });
    this.search(this.query());
  }

  protected open(): void {
    if (!this.visible()) this.recent.set(readCache().recentGitRepositories);
    this.visible.set(true);
  }

  protected closeFromOutside(target: EventTarget | null): void {
    if (
      this.visible() &&
      target instanceof Node &&
      !this.hostElement.nativeElement.contains(target)
    ) {
      this.visible.set(false);
      this.activeUrl.set(null);
    }
  }

  protected closeFromEscape(event: Event): void {
    if (!this.visible()) return;
    event.preventDefault();
    event.stopPropagation();
    this.field().nativeElement.focus();
    this.visible.set(false);
    this.activeUrl.set(null);
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.open();
      const rows = this.rows().filter((row) => !row.added);
      if (!rows.length) return;
      const active = rows.findIndex((row) => row.cloneUrl === this.activeUrl());
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next =
        active < 0 && step < 0 ? rows.length - 1 : (active + step + rows.length) % rows.length;
      this.activeUrl.set(rows[next].cloneUrl);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const row = this.visible() ? this.activeRow() : undefined;
      if (row) this.pick(row);
      else if (looksLikeUrl(this.query())) this.add([this.query()]);
    }
  }

  protected paste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!/[\r\n]/.test(text) && !looksLikeUrl(text)) return;
    const entries = text.split(/\r\n|\n|\r/).filter((entry) => entry.trim());
    if (!entries.length) return;
    event.preventDefault();
    this.add(entries);
  }

  search(text: string): void {
    this.query.set(text);
    this.activeUrl.set(null);
    this.results.set([]);
    this.message.set('');
    clearTimeout(this.timer);
    const request = ++this.latestRequest;
    const source = this.source();
    this.loading.set(!!source && !!text.trim());
    if (source && text.trim()) {
      this.timer = setTimeout(() => void this.runSearch(source, text, request), SEARCH_DELAY_MS);
    }
  }

  private async runSearch(source: AvailableSource, text: string, request: number): Promise<void> {
    try {
      const result = await source.search(text);
      if (request !== this.latestRequest) return;
      this.message.set(result.Message);
      this.results.set(result.Projects ?? []);
    } catch (error) {
      if (request !== this.latestRequest) return;
      this.message.set(error instanceof Error ? error.message : String(error));
    } finally {
      if (request === this.latestRequest) this.loading.set(false);
    }
  }

  toggleFavourite(row: SearchRow): void {
    const next = row.favourite
      ? this.favourites().filter((url) => url !== row.cloneUrl)
      : [row.cloneUrl, ...this.favourites()];
    this.field().nativeElement.focus({ preventScroll: true });
    this.favouriteSettings.save(next);
  }

  pick(row: SearchRow): void {
    if (!row.added) this.add([row.cloneUrl]);
  }

  private add(entries: string[]): void {
    this.picked.emit(entries);
    this.search('');
    this.field().nativeElement.focus({ preventScroll: true });
    this.visible.set(false);
  }
}
