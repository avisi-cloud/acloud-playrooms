import { Component, computed, inject, input, model } from '@angular/core';
import { GitBranchPickerComponent } from '../git-branch-picker/git-branch-picker';
import { GitLabRepoPickerComponent } from '../gitlab-repo-picker/gitlab-repo-picker';
import { FavouriteGitRepositoriesService } from '../../../core/services/favourite-git-repositories';
import { StringListEditorComponent } from '../string-list-editor/string-list-editor';
import { PLAYROOM_OPTION_TEXTS } from '../../data';
import {
  gitRepositoryProblem,
  gitRepositoryUrlWithoutCredentials,
  gitTokenHint,
  httpsFromSshRemote,
  readCache,
} from '../../utils';

@Component({
  selector: 'app-git-repository-editor',
  imports: [StringListEditorComponent, GitLabRepoPickerComponent, GitBranchPickerComponent],
  template: `<app-string-list-editor
      [label]="optionTexts.git.label"
      [hint]="optionTexts.git.hint"
      [values]="values()"
      (valuesChange)="values.set($event)"
      [itemErrors]="problems()"
      [itemActions]="httpsActions()"
      [itemHints]="tokenHints()"
      [itemControl]="branchControl"
      [suggestions]="suggestions()"
      [suggestionLabels]="suggestionLabels()"
      placeholder="https://gitlab.avisi.cloud/team/repo.git"
      addLabel="add git repo"
      itemLabel="git repository"
    />
    <ng-template #branchControl let-entry let-index="index">
      <app-git-branch-picker
        [entry]="entry"
        [position]="index + 1"
        (chosen)="replaceAt(index, $event)"
      />
    </ng-template>
    <app-gitlab-repo-picker (picked)="add($event)" />`,
})
export class GitRepositoryEditorComponent {
  readonly values = model.required<string[]>();
  /** The create form's environment variables, which say which clone token is forwarded. */
  readonly environmentVariables = input<string[]>([]);
  readonly optionTexts = PLAYROOM_OPTION_TEXTS;
  private readonly favourites = inject(FavouriteGitRepositoriesService);
  readonly suggestionLabels = computed(() =>
    Object.fromEntries(this.favourites.favouriteGitRepositories().map((url) => [url, '★ ' + url])),
  );
  private readonly recentGitRepositories = readCache().recentGitRepositories;

  readonly problems = computed(() => this.values().map(gitRepositoryProblem));
  readonly httpsActions = computed(() =>
    this.values().map((entry) => {
      const value = httpsFromSshRemote(entry);
      return value ? { label: 'Use HTTPS instead', value } : undefined;
    }),
  );
  readonly tokenHints = computed(() =>
    this.values().map((entry) => gitTokenHint(entry, this.environmentVariables())),
  );

  replaceAt(index: number, entry: string): void {
    this.values.set(this.values().map((value, current) => (current === index ? entry : value)));
  }

  /** Adds a repository chosen in the GitLab picker, once. */
  add(url: string): void {
    const listed = new Set(this.values().map(gitRepositoryUrlWithoutCredentials));
    if (listed.has(url)) return;
    // The list always keeps one blank row; the pick fills it instead of leaving it above.
    const blank = this.values().findIndex((value) => !value.trim());
    this.values.set(
      blank < 0
        ? [...this.values(), url]
        : this.values().map((value, index) => (index === blank ? url : value)),
    );
  }

  /** Favourites first, then recent repositories, excluding URLs already listed. */
  readonly suggestions = computed(() => {
    const listed = new Set(this.values().map(gitRepositoryUrlWithoutCredentials));
    return [
      ...new Set([...this.favourites.favouriteGitRepositories(), ...this.recentGitRepositories]),
    ].filter((url) => !listed.has(url));
  });
}
