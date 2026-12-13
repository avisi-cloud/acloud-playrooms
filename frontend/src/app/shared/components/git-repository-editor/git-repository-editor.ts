import { Component, computed, inject, input, model } from '@angular/core';
import { EnvironmentService } from '../../../core/services/environment';
import {
  gitRepositoryProblem,
  gitRepositorySelectionKey,
  gitRepositoryUrlWithoutCredentials,
  gitTokenHint,
  httpsFromSshRemote,
  tokenAcloudClonesWith,
  tokensAcceptedByHost,
} from '../../utils';
import { GitBranchPickerComponent } from '../git-branch-picker/git-branch-picker';
import { GitRepositorySearchComponent } from '../git-repository-search/git-repository-search';

type RepositorySourceTag = 'GitLab' | 'GitHub' | 'Git';

function repositorySourceTag(host: string): RepositorySourceTag {
  if (host === 'github.com') return 'GitHub';
  if (host.includes('gitlab')) return 'GitLab';
  return 'Git';
}

function repositoryAddress(entry: string): { host: string; path: string } {
  const url = gitRepositoryUrlWithoutCredentials(httpsFromSshRemote(entry) ?? entry);
  try {
    const address = new URL(url);
    const path = address.pathname
      .replace(/^\//, '')
      .replace(/\/+$/, '')
      .replace(/\.git$/, '');
    return { host: address.hostname.toLowerCase(), path: path || address.host };
  } catch {
    const remote = /^git@([^:]+):(.+)$/.exec(url);
    if (remote) return { host: remote[1].toLowerCase(), path: remote[2].replace(/\.git$/, '') };
    return { host: '', path: url };
  }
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
      const { host, path } = repositoryAddress(entry);
      const separator = path.lastIndexOf('/') + 1;
      const problem = gitRepositoryProblem(entry);
      const acceptedTokens = tokensAcceptedByHost(host);
      const tokenPassed =
        !problem &&
        acceptedTokens.length > 0 &&
        (passGitTokens || (cloneToken !== undefined && acceptedTokens.includes(cloneToken)));
      return [
        {
          index,
          entry,
          source: repositorySourceTag(host),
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
