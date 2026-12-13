import { Component, computed, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { wailsApi, type GitBranches } from '../../../core/services/wails-api';
import { gitRepositoryProblem, gitRepositoryWithRef, parseGitRepository } from '../../utils';

/** Waits for a pause in typing the URL, so one read runs per repository instead of per key. */
const LOOKUP_DELAY_MS = 400;

/** The branch of one git row, for repositories on a host glab or gh is logged in to. */
@Component({
  selector: 'app-git-branch-picker',
  imports: [FormsModule, SelectModule],
  styles: `
    p-select {
      max-width: 100%;
      min-width: 0;
      --p-select-sm-font-size: 12px;
      --p-select-sm-padding-x: 8px;
      --p-select-sm-padding-y: 4px;
      --p-select-dropdown-width: 26px;
    }
  `,
  template: `
    @if (branches(); as list) {
      <div class="git-branch-picker">
        <p-select
          [options]="options()"
          optionLabel="label"
          optionValue="value"
          [ngModel]="selected()"
          (ngModelChange)="choose($event)"
          [filter]="true"
          [resetFilterOnHide]="true"
          filterBy="label"
          size="small"
          scrollHeight="9rem"
          [motionOptions]="branchMenuMotion"
          appendTo="body"
          [ariaLabel]="'Branch of git repository ' + position()"
        >
          <ng-template #selectedItem let-branch>{{ branch.value }}</ng-template>
        </p-select>
        @if (list.Truncated) {
          <small class="field-hint">Only the first branches are listed.</small>
        }
      </div>
    } @else if (ref()) {
      <small class="field-hint">{{ ref() }}</small>
    }
    @if (message()) {
      <small class="field-hint">{{ message() }}</small>
    }
  `,
})
export class GitBranchPickerComponent {
  /** The row as typed, URL and ref. */
  readonly entry = input.required<string>();
  /** The row number shown to the user, starting at 1. */
  readonly position = input.required<number>();
  /** The row with the chosen branch; the plain URL for the default branch. */
  readonly chosen = output<string>();

  readonly branches = signal<GitBranches | null>(null);
  readonly message = signal('');
  // Finish removing the previous menu before the select can reopen it.
  protected readonly branchMenuMotion = { leave: false };
  private readonly url = computed(() =>
    gitRepositoryProblem(this.entry()) ? '' : parseGitRepository(this.entry()).url,
  );
  private latestRequest = 0;

  readonly ref = computed(() =>
    gitRepositoryProblem(this.entry()) ? '' : parseGitRepository(this.entry()).ref,
  );
  readonly selected = computed(() => this.ref() || this.branches()?.DefaultBranch || '');

  readonly options = computed(() => {
    const list = this.branches();
    if (!list) return [];
    const names = [...list.Branches];
    const ref = this.ref();
    // A tag, commit or unlisted branch typed by hand stays visible instead of vanishing.
    if (ref && !names.includes(ref)) names.unshift(ref);
    return names.map((name) => ({
      label: name === list.DefaultBranch ? `${name} (default)` : name,
      value: name,
    }));
  });

  constructor() {
    effect((onCleanup) => {
      const url = this.url();
      const request = ++this.latestRequest;
      this.branches.set(null);
      this.message.set('');
      if (!url) return;
      const timer = setTimeout(() => void this.load(url, request), LOOKUP_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  choose(branch: string): void {
    const list = this.branches();
    this.chosen.emit(
      gitRepositoryWithRef(this.entry(), branch === list?.DefaultBranch ? '' : branch),
    );
  }

  private async load(url: string, request: number): Promise<void> {
    try {
      const result = await wailsApi.listGitBranches(url);
      if (request !== this.latestRequest) return;
      this.message.set(result.Message);
      this.branches.set(result.Available ? result : null);
    } catch (error) {
      if (request !== this.latestRequest) return;
      this.message.set(error instanceof Error ? error.message : String(error));
    }
  }
}
