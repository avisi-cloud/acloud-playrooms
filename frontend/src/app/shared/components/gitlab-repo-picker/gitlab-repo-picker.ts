import {
  Component,
  computed,
  effect,
  ElementRef,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { wailsApi, type GitLabProject, type GitLabSearch } from '../../../core/services/wails-api';
import { OverlayFocusDirective } from '../../directives';
import { readCache, updateCache } from '../../utils';

/** Waits for a pause in typing, so one search runs per word instead of per key. */
const SEARCH_DELAY_MS = 250;

interface PickerRow {
  path: string;
  description: string;
  cloneUrl: string;
  favourite: boolean;
}

/** "https://host/group/project.git" → "group/project", for favourites saved as clone URLs. */
function pathFromCloneUrl(url: string): string {
  try {
    return new URL(url).pathname.replace(/^\//, '').replace(/\.git$/, '');
  } catch {
    return url;
  }
}

/**
 * A place to search for repositories. A second source (GitHub, #295) adds an entry here and
 * a `source` input; the modal below only talks to this shape.
 */
interface RepositorySource {
  label: string;
  search: (text: string) => Promise<GitLabSearch>;
}

const GITLAB_SOURCE: RepositorySource = {
  label: 'GitLab',
  search: (text) => wailsApi.searchGitLabRepositories(text),
};

@Component({
  selector: 'app-gitlab-repo-picker',
  imports: [FormsModule, ButtonModule, DialogModule, InputTextModule, OverlayFocusDirective],
  template: `
    @if (status() === 'available') {
      <p-button
        #opener
        [label]="'Search ' + source.label"
        icon="pi pi-search"
        severity="secondary"
        [text]="true"
        size="small"
        (click)="visible.set(true)"
      />
    } @else if (status() === 'unavailable') {
      <p class="field-hint picker-unavailable">{{ unavailableHint() }}</p>
    }
    <p-dialog
      [appOverlayFocus]="'Search ' + source.label"
      [appOverlayVisible]="visible()"
      [header]="'Search ' + source.label"
      [modal]="true"
      [draggable]="false"
      closeAriaLabel="Close search"
      [resizable]="false"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [style]="{ width: '34rem' }"
      styleClass="av-dialog"
      appendTo="body"
      [closeOnEscape]="false"
      [dismissableMask]="true"
      (onShow)="opened()"
    >
      <div class="picker-body" role="presentation" (keydown.escape)="closeFromEscape($event)">
        <input
          pInputText
          class="picker-search"
          [placeholder]="'Type to search your ' + source.label + ' projects'"
          [ngModel]="query()"
          (ngModelChange)="search($event)"
          (keydown)="keydown($event)"
          [attr.aria-label]="'Search ' + source.label + ' projects'"
          [attr.aria-activedescendant]="activeId()"
        />
        <p class="picker-meta" aria-live="polite">
          @if (host()) {
            {{ host() }} · projects you are a member of
          }
          @if (loading()) {
            · searching…
          }
        </p>
        @if (message()) {
          <p class="picker-message" role="alert">{{ message() }}</p>
        }
        <ul class="picker-list" [attr.aria-label]="source.label + ' projects'">
          @for (row of rows(); track row.cloneUrl; let index = $index) {
            <li
              class="picker-row"
              [class.active]="index === activeIndex()"
              [id]="'picker-row-' + index"
            >
              <button
                type="button"
                class="picker-star"
                [attr.aria-pressed]="row.favourite"
                [attr.aria-label]="
                  (row.favourite ? 'Remove favourite ' : 'Add favourite ') + row.path
                "
                (click)="toggleFavourite(row)"
              >
                {{ row.favourite ? '★' : '☆' }}
              </button>
              <button type="button" class="picker-pick" tabindex="-1" (click)="pick(row)">
                <span class="picker-path">{{ row.path }}</span>
                @if (row.description) {
                  <span class="picker-description">{{ row.description }}</span>
                }
              </button>
            </li>
          } @empty {
            @if (query().trim() && !loading() && !message()) {
              <li class="picker-empty">No projects you are a member of match this.</li>
            }
          }
        </ul>
      </div>
    </p-dialog>
  `,
  styles: `
    .picker-unavailable {
      margin: 0.25rem 0 0;
    }
    .picker-search {
      width: 100%;
    }
    .picker-meta {
      margin: 0.4rem 0;
      min-height: 1.2rem;
      font-size: 0.8rem;
      color: var(--tx-2);
    }
    .picker-message {
      margin: 0.4rem 0;
      color: var(--bad);
    }
    .picker-list {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 22rem;
      overflow: auto;
    }
    .picker-row {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      border-radius: var(--r-sm);
    }
    .picker-row.active,
    .picker-row:hover {
      background: var(--surf-3);
    }
    .picker-star,
    .picker-pick {
      background: none;
      border: 0;
      color: inherit;
      cursor: pointer;
      text-align: left;
      padding: 0.4rem;
    }
    .picker-pick {
      flex: 1;
      display: flex;
      flex-direction: column;
    }
    .picker-path {
      color: var(--tx);
    }
    .picker-description {
      font-size: 0.8rem;
      color: var(--tx-2);
    }
    .picker-empty {
      padding: 0.4rem;
      color: var(--tx-2);
    }
  `,
})
export class GitLabRepoPickerComponent {
  readonly visible = model(false);
  readonly source = GITLAB_SOURCE;
  /** The button shows only once the source answered that it can search. */
  readonly status = signal<'checking' | 'available' | 'unavailable'>('checking');
  readonly unavailableHint = signal('');
  readonly activeIndex = signal(-1);
  /** The chosen project's HTTPS clone URL. */
  readonly picked = output<string>();

  readonly query = signal('');
  readonly host = signal('');
  readonly message = signal('');
  readonly loading = signal(false);
  private readonly results = signal<GitLabProject[]>([]);
  private readonly favourites = signal<string[]>(readCache().favouriteGitRepositories);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private latestRequest = 0;

  /** Favourites matching the text first, then GitLab's hits that are not favourites. */
  readonly rows = computed<PickerRow[]>(() => {
    const needle = this.query().trim().toLowerCase();
    const favouriteRows = this.favourites()
      .map((cloneUrl) => ({ cloneUrl, path: pathFromCloneUrl(cloneUrl) }))
      .filter((row) => !needle || row.path.toLowerCase().includes(needle))
      .map((row) => ({
        ...row,
        description:
          this.results().find((project) => project.CloneURL === row.cloneUrl)?.Description ?? '',
        favourite: true,
      }));
    const favouriteUrls = new Set(favouriteRows.map((row) => row.cloneUrl));
    const hits = this.results()
      .filter((project) => !favouriteUrls.has(project.CloneURL))
      .map((project) => ({
        path: project.Path,
        description: project.Description,
        cloneUrl: project.CloneURL,
        favourite: false,
      }));
    return [...favouriteRows, ...hits];
  });

  readonly activeId = computed(() =>
    this.activeIndex() >= 0 ? `picker-row-${this.activeIndex()}` : null,
  );

  private readonly opener = viewChild('opener', { read: ElementRef });
  private wasOpen = false;

  constructor() {
    void this.checkAvailability();
    // The dialog's own hide event does not fire here, so focus goes back to the button directly.
    effect(() => {
      const open = this.visible();
      if (this.wasOpen && !open)
        setTimeout(() => this.opener()?.nativeElement.querySelector('button')?.focus());
      this.wasOpen = open;
    });
  }

  /** Hides the button, with the fix as a hint, when glab is missing or logged out. */
  private async checkAvailability(): Promise<void> {
    try {
      const result = await this.source.search('');
      this.host.set(result.Host);
      this.status.set(result.Available ? 'available' : 'unavailable');
      this.unavailableHint.set(result.Message);
    } catch (error) {
      this.status.set('unavailable');
      this.unavailableHint.set(error instanceof Error ? error.message : String(error));
    }
  }

  /** Starts with a fresh search box each time the dialog opens. */
  opened(): void {
    this.query.set('');
    this.results.set([]);
    this.message.set('');
    this.activeIndex.set(-1);
  }

  /** Esc closes only the picker, not the create drawer behind it. */
  closeFromEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.visible.set(false);
  }

  /** ↑/↓ move through the results, Enter picks; Esc is the dialog's own. */
  keydown(event: KeyboardEvent): void {
    const count = this.rows().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!count) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.activeIndex.set((this.activeIndex() + step + count) % count);
      document.getElementById(this.activeId() ?? '')?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const row = this.rows()[this.activeIndex()];
      if (row) this.pick(row);
    }
  }

  search(text: string): void {
    this.query.set(text);
    this.activeIndex.set(-1);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.runSearch(text), SEARCH_DELAY_MS);
  }

  private async runSearch(text: string): Promise<void> {
    const request = ++this.latestRequest;
    this.loading.set(true);
    try {
      const result = await this.source.search(text);
      // A slower, older search must not overwrite the newest one.
      if (request !== this.latestRequest) return;
      this.host.set(result.Host);
      this.message.set(result.Message);
      this.results.set(result.Projects ?? []);
    } catch (error) {
      if (request !== this.latestRequest) return;
      this.message.set(error instanceof Error ? error.message : String(error));
      this.results.set([]);
    } finally {
      if (request === this.latestRequest) this.loading.set(false);
    }
  }

  toggleFavourite(row: PickerRow): void {
    const next = row.favourite
      ? this.favourites().filter((url) => url !== row.cloneUrl)
      : [row.cloneUrl, ...this.favourites()];
    this.favourites.set(next);
    updateCache({ favouriteGitRepositories: next });
  }

  pick(row: PickerRow): void {
    this.picked.emit(row.cloneUrl);
    this.visible.set(false);
  }
}
