import { Component, computed, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { wailsApi, type GitLabProject } from '../../../core/services/wails-api';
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

@Component({
  selector: 'app-gitlab-repo-picker',
  imports: [FormsModule, ButtonModule, DialogModule, InputTextModule],
  template: `
    <p-dialog
      header="Search GitLab"
      [modal]="true"
      [(visible)]="visible"
      [style]="{ width: '34rem' }"
      [dismissableMask]="true"
      (onShow)="opened()"
    >
      <input
        pInputText
        class="picker-search"
        placeholder="Type to search your GitLab projects"
        [ngModel]="query()"
        (ngModelChange)="search($event)"
        aria-label="Search GitLab projects"
      />
      <p class="picker-meta">
        @if (host()) {
          {{ host() }} · projects you are a member of
        }
        @if (loading()) {
          · searching…
        }
      </p>
      @if (message()) {
        <p class="picker-message" role="status">{{ message() }}</p>
      }
      <ul class="picker-list" aria-label="GitLab projects">
        @for (row of rows(); track row.cloneUrl) {
          <li class="picker-row">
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
            <button type="button" class="picker-pick" (click)="pick(row)">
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
    </p-dialog>
  `,
  styles: `
    .picker-search {
      width: 100%;
    }
    .picker-meta {
      margin: 0.4rem 0;
      font-size: 0.8rem;
      color: var(--tx-2);
    }
    .picker-message {
      color: var(--tx-2);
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
      border-radius: 6px;
    }
    .picker-pick:hover,
    .picker-pick:focus-visible {
      background: var(--surf-3);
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

  /** Checks glab once when the dialog opens, so a missing login shows before typing. */
  opened(): void {
    void this.runSearch('');
  }

  search(text: string): void {
    this.query.set(text);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.runSearch(text), SEARCH_DELAY_MS);
  }

  private async runSearch(text: string): Promise<void> {
    const request = ++this.latestRequest;
    this.loading.set(true);
    try {
      const result = await wailsApi.searchGitLabRepositories(text);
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
