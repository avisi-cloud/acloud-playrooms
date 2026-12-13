import { Component, computed, inject, input, model } from '@angular/core';
import { EnvironmentService } from '../../../core/services/environment';
import {
  gitRepositoryHostAndPath,
  gitRepositoryProblem,
  gitRepositorySelectionKey,
  gitTokenHint,
  httpsFromSshRemote,
  tokenAcloudClonesWith,
  tokensAcceptedByHost,
} from '../../utils';
import { GitBranchPickerComponent } from '../git-branch-picker/git-branch-picker';
import { GitRepositorySearchComponent } from '../git-repository-search/git-repository-search';

export type RepositorySourceTag = 'GitLab' | 'GitHub' | 'Git';

export function repositorySourceTag(host: string | undefined): RepositorySourceTag {
  if (host === 'github.com') return 'GitHub';
  if (host?.includes('gitlab')) return 'GitLab';
  return 'Git';
}

@Component({
  selector: 'app-git-repository-editor',
  imports: [GitRepositorySearchComponent, GitBranchPickerComponent],
  templateUrl: './git-repository-editor.html',
  styleUrl: './git-repository-editor.css',
})
export class GitRepositoryEditorComponent {
  readonly values = model.required<string[]>();
  readonly environmentVariables = input<string[]>([]);
  private readonly environment = inject(EnvironmentService);

  protected readonly cards = computed(() => {
    const environmentVariables = this.environmentVariables();
    const cloneToken = tokenAcloudClonesWith(environmentVariables);
    const passGitTokens = this.environment.passGitTokens();
    return this.values().flatMap((entry, index) => {
      if (!entry.trim()) return [];
      const address = gitRepositoryHostAndPath(entry);
      const path = address?.path ?? entry.trim();
      const separator = address ? path.lastIndexOf('/') + 1 : 0;
      const problem = gitRepositoryProblem(entry);
      const acceptedTokens = address ? tokensAcceptedByHost(address.host) : [];
      const tokenPassed =
        !problem &&
        acceptedTokens.length > 0 &&
        (passGitTokens || (cloneToken !== undefined && acceptedTokens.includes(cloneToken)));
      return [
        {
          index,
          entry,
          source: repositorySourceTag(address?.host),
          path,
          group: path.slice(0, separator),
          name: path.slice(separator),
          problem,
          https: httpsFromSshRemote(entry),
          tokenPassed,
          tokenHint: tokenPassed ? '' : gitTokenHint(entry, environmentVariables),
        },
      ];
    });
  });

  replaceAt(index: number, entry: string): void {
    this.values.update((values) =>
      values.map((value, current) => (current === index ? entry : value)),
    );
  }

  removeAt(index: number): void {
    this.values.update((values) => values.filter((_, current) => current !== index));
  }

  add(entries: string[]): void {
    const values = this.values().filter((entry) => entry.trim());
    const listed = new Set(values.map(gitRepositorySelectionKey));
    for (const entry of entries) {
      if (!entry.trim()) continue;
      const key = gitRepositorySelectionKey(entry);
      if (listed.has(key)) continue;
      listed.add(key);
      values.push(entry);
    }
    this.values.set(values);
  }
}
